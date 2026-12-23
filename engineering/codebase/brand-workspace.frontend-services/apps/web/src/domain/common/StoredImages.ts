/** Where a stored image is read: a small version for lists and cards, and the original for its full size. */
export interface StoredImage {
  readonly thumbnail: string;
  readonly original: string;
}

/** Names an image of the organization's media library. */
export function mediaImage(organizationId: string, mediaId: string): StoredImage {
  const path = `/api/organizations/${encodeURIComponent(organizationId)}/media/${encodeURIComponent(mediaId)}`;
  return { thumbnail: `${path}/thumbnail`, original: `${path}/content` };
}

/** Names a brand photo by its fingerprint. */
export function commerceImage(organizationId: string, brandId: string, sha256: string): StoredImage {
  const brand = `/api/organizations/${encodeURIComponent(organizationId)}/brands/${encodeURIComponent(brandId)}`;
  const original = `${brand}/commerce/media/${encodeURIComponent(sha256)}`;
  return { thumbnail: `${original}/thumbnail`, original };
}
