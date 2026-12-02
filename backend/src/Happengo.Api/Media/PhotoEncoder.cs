using SkiaSharp;

namespace Happengo.Api.Media;

internal sealed record EncodedPhoto(byte[] Full, byte[] Thumbnail, int Width, int Height);

internal static class PhotoEncoder
{
    internal const int MaxBytes = 5 * 1024 * 1024;

    internal static EncodedPhoto? Encode(byte[] bytes)
    {
        if (bytes.Length is 0 or > MaxBytes || !HasSupportedMagic(bytes)) return null;
        using var data = SKData.CreateCopy(bytes);
        using var codec = SKCodec.Create(data);
        if (codec is null) return null;
        var width = codec.Info.Width;
        var height = codec.Info.Height;
        if (width is <= 0 or > 12000 || height is <= 0 or > 12000 || (long)width * height > 40_000_000) return null;

        var input = new SKImageInfo(width, height, SKColorType.Rgba8888, SKAlphaType.Premul);
        using var decoded = new SKBitmap(input);
        if (codec.GetPixels(input, decoded.GetPixels()) != SKCodecResult.Success) return null;

        var orientation = codec.EncodedOrigin;
        var swapped = orientation is SKEncodedOrigin.LeftTop or SKEncodedOrigin.RightTop or SKEncodedOrigin.RightBottom or SKEncodedOrigin.LeftBottom;
        var (orientedWidth, orientedHeight) = swapped ? (height, width) : (width, height);

        var full = Render(1600);
        var thumbnail = Render(480);
        return new EncodedPhoto(full.Bytes, thumbnail.Bytes, full.Width, full.Height);

        (byte[] Bytes, int Width, int Height) Render(int edge)
        {
            var scale = Math.Min(1f, (float)edge / Math.Max(orientedWidth, orientedHeight));
            var outputWidth = Math.Max(1, (int)Math.Round(orientedWidth * scale));
            var outputHeight = Math.Max(1, (int)Math.Round(orientedHeight * scale));
            using var output = new SKBitmap(new SKImageInfo(outputWidth, outputHeight, SKColorType.Rgba8888, SKAlphaType.Opaque));
            using var canvas = new SKCanvas(output);
            canvas.Clear(SKColors.White);
            canvas.Scale((float)outputWidth / orientedWidth, (float)outputHeight / orientedHeight);
            var matrix = orientation switch
            {
                SKEncodedOrigin.TopRight => Affine(-1, 0, width, 0, 1, 0),
                SKEncodedOrigin.BottomRight => Affine(-1, 0, width, 0, -1, height),
                SKEncodedOrigin.BottomLeft => Affine(1, 0, 0, 0, -1, height),
                SKEncodedOrigin.LeftTop => Affine(0, 1, 0, 1, 0, 0),
                SKEncodedOrigin.RightTop => Affine(0, -1, height, 1, 0, 0),
                SKEncodedOrigin.RightBottom => Affine(0, -1, height, -1, 0, width),
                SKEncodedOrigin.LeftBottom => Affine(0, 1, 0, -1, 0, width),
                _ => SKMatrix.Identity,
            };
            canvas.Concat(in matrix);
            using var image = SKImage.FromBitmap(decoded);
            canvas.DrawImage(image, 0, 0, new SKSamplingOptions(SKFilterMode.Linear));
            using var encoded = output.Encode(SKEncodedImageFormat.Jpeg, 82);
            return (encoded.ToArray(), outputWidth, outputHeight);
        }
    }

    private static SKMatrix Affine(float x, float skewX, float tx, float skewY, float y, float ty) =>
        new(x, skewX, tx, skewY, y, ty, 0, 0, 1);

    private static bool HasSupportedMagic(ReadOnlySpan<byte> bytes) =>
        bytes.StartsWith(new byte[] { 0xff, 0xd8, 0xff })
        || bytes.StartsWith(new byte[] { 0x89, 0x50, 0x4e, 0x47 })
        || (bytes.Length >= 12 && bytes.StartsWith("RIFF"u8) && bytes[8..].StartsWith("WEBP"u8));
}
