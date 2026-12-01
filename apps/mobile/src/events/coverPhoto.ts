import * as ImagePicker from "expo-image-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { File } from "expo-file-system";
import { Platform } from "react-native";
import { fetchClient } from "@/api/client";
import { coverResize, validCoverSize } from "./coverPhotoGeometry";

export type PreparedCover = { uri: string; bytes: ArrayBuffer };

export async function pickCover(): Promise<PreparedCover | null> {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsMultipleSelection: false });
  if (result.canceled) return null;
  const asset = result.assets[0];
  if (!asset) throw new Error("Missing image");

  const context = ImageManipulator.manipulate(asset.uri);
  const resize = coverResize(asset.width, asset.height);
  if (resize) context.resize(resize);
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
  let bytes: ArrayBuffer;
  if (Platform.OS === "web") {
    const response = await fetch(saved.uri);
    if (!response.ok) throw new Error("Could not read the image");
    bytes = await response.arrayBuffer();
  } else {
    bytes = (await new File(saved.uri).bytes()).buffer;
  }

  if (!validCoverSize(bytes.byteLength)) throw new Error("Invalid cover size");
  return { uri: saved.uri, bytes };
}

export async function saveCover(eventId: string, cover: PreparedCover | null) {
  const params = { path: { eventId } };
  if (!cover) {
    const removed = await fetchClient.DELETE("/v1/media/events/{eventId}/cover", { params });
    if (!removed.data) throw new Error("Could not remove the cover");
    return removed.data;
  }

  const grant = await fetchClient.POST("/v1/media/events/{eventId}/cover/upload-url", {
    params,
    body: { contentType: "image/jpeg" },
  });
  if (!grant.data) throw new Error("Could not request an upload");
  const upload = await fetch(grant.data.uploadUrl, {
    method: "PUT",
    headers: grant.data.headers,
    body: cover.bytes,
  });
  if (!upload.ok) throw new Error("Could not upload the cover");

  const confirmed = await fetchClient.POST("/v1/media/events/{eventId}/cover/confirm", {
    params,
    body: { blobName: grant.data.blobName },
  });
  if (!confirmed.data) throw new Error("Could not confirm the cover");
  return confirmed.data;
}
