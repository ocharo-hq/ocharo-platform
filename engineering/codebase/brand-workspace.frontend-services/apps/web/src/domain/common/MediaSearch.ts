import type { MediaAsset } from './models/Workspace';

/** Finds the images whose name, source or fingerprint holds every word of the query, in any order. */
export function searchMedia(assets: readonly MediaAsset[], query: string): readonly MediaAsset[] {
  const words = query.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return assets;
  return assets.filter((asset) => {
    const text = `${asset.fileName} ${asset.provenance} ${asset.sha256}`.toLocaleLowerCase();
    return words.every((word) => text.includes(word));
  });
}
