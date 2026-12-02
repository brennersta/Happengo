import * as ImagePicker from "expo-image-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { File } from "expo-file-system";
import { Platform } from "react-native";
import { coverResize, validCoverSize } from "./coverPhotoGeometry";

export type PreparedPhoto = { uri: string; bytes: ArrayBuffer };

export async function pickEventPhotos(limit: number, maxEdge?: number): Promise<PreparedPhoto[]> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"], allowsMultipleSelection: limit > 1, selectionLimit: limit,
  });
  if (result.canceled) return [];
  const prepared: PreparedPhoto[] = [];
  for (const asset of result.assets.slice(0, limit)) {
    const context = ImageManipulator.manipulate(asset.uri);
    const resize = coverResize(asset.width, asset.height, maxEdge);
    if (resize) context.resize(resize);
    const image = await context.renderAsync();
    let candidate: PreparedPhoto | undefined;
    for (const compress of [0.8, 0.62, 0.45]) {
      const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress });
      const bytes = Platform.OS === "web"
        ? await fetch(saved.uri).then((response) => response.arrayBuffer())
        : (await new File(saved.uri).bytes()).buffer;
      if (validCoverSize(bytes.byteLength + 1024)) {
        candidate = { uri: saved.uri, bytes };
        break;
      }
    }
    if (!candidate) throw new Error("invalid_photo");
    prepared.push(candidate);
  }
  return prepared;
}
