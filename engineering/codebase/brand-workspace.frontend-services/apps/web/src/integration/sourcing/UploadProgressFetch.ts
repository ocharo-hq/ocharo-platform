/** Reports the bytes of a request body sent so far; `total` is absent while the browser cannot tell it. */
export type UploadProgress = (sent: number, total?: number) => void;

/** @internal Reads the header block XMLHttpRequest reports. */
function responseHeaders(block: string): Headers {
  const headers = new Headers();
  for (const line of block.split(/[\r\n]+/)) {
    const at = line.indexOf(':');
    if (at > 0) headers.append(line.slice(0, at), line.slice(at + 1).trim());
  }
  return headers;
}

/** A `fetch` over XMLHttpRequest that reports upload progress; takes a URL string and answers with text. */
export function uploadProgressFetch(onProgress: UploadProgress): typeof fetch {
  return (input, init = {}) =>
    new Promise<Response>((resolve, reject) => {
      const signal = init.signal;
      const aborted = () => new DOMException('The upload was aborted.', 'AbortError');
      if (signal?.aborted) {
        reject(aborted());
        return;
      }
      const request = new XMLHttpRequest();
      const abort = () => request.abort();
      request.open(init.method ?? 'GET', String(input));
      request.withCredentials = init.credentials === 'include';
      new Headers(init.headers).forEach((value, name) => request.setRequestHeader(name, value));
      request.upload.addEventListener('progress', (event) =>
        onProgress(event.loaded, event.lengthComputable ? event.total : undefined),
      );
      request.addEventListener('load', () =>
        resolve(
          new Response(request.responseText || null, {
            status: request.status,
            headers: responseHeaders(request.getAllResponseHeaders()),
          }),
        ),
      );
      request.addEventListener('error', () => reject(new TypeError('The network request failed.')));
      request.addEventListener('abort', () => reject(aborted()));
      request.addEventListener('loadend', () => signal?.removeEventListener('abort', abort));
      signal?.addEventListener('abort', abort, { once: true });
      request.send((init.body ?? null) as XMLHttpRequestBodyInit | null);
    });
}
