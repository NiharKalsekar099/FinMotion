import {NextRequest, NextResponse} from 'next/server';
import {apiError} from '../../../../src/cloud/contracts';
import {getStudioStorage} from '../../../../src/cloud/storage';

export async function GET(
  request: NextRequest,
  context: {params: Promise<{key: string[]}>},
) {
  const {key: segments} = await context.params;
  if (!Array.isArray(segments) || segments.length < 4) {
    return apiError(400, 'INVALID_MEDIA_KEY', 'Malformed media path.');
  }

  if (segments.some(seg => !seg || seg.includes('..') || seg.includes('\\'))) {
    return apiError(400, 'INVALID_MEDIA_KEY', 'Unsafe media path.');
  }

  // Only serve media under projects/<projectId>/runs/<runId>/<filename>
  const key = segments.join('/');
  if (!/^projects\/proj_[a-zA-Z0-9_-]+\/runs\/run-[a-zA-Z0-9_-]+\/(video-draft\.mp4|video-final\.mp4|cover\.jpg|voiceover\.mp3)$/.test(key)) {
    return apiError(403, 'FORBIDDEN_MEDIA_KEY', 'Access to this storage key is not allowed.');
  }

  const storage = getStudioStorage();
  if (storage.backend === 'r2') {
    const signedUrl = await storage.getMediaReadUrl(key, 3600);
    return NextResponse.redirect(signedUrl, 302);
  }

  const rangeHeader = request.headers.get('range');
  if (rangeHeader) {
    const match = rangeHeader.match(/^bytes=(\d+)-(\d*)$/);
    if (!match) {
      return new NextResponse(null, {status: 416});
    }
    const start = Number(match[1]);
    const end = match[2] ? Number(match[2]) : undefined;
    const slice = await storage.getBinary(key, {start, end});
    if (!slice) {
      return apiError(404, 'MEDIA_NOT_FOUND', 'Media asset not found.');
    }
    if (start >= slice.totalLength) {
      return new NextResponse(null, {
        status: 416,
        headers: {'Content-Range': `bytes */${slice.totalLength}`},
      });
    }
    const actualEnd = start + slice.bytes.length - 1;
    return new NextResponse(new Uint8Array(slice.bytes), {
      status: 206,
      headers: {
        'Content-Type': slice.contentType,
        'Content-Length': String(slice.bytes.length),
        'Content-Range': `bytes ${start}-${actualEnd}/${slice.totalLength}`,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'private, max-age=60',
      },
    });
  }

  const full = await storage.getBinary(key);
  if (!full) {
    return apiError(404, 'MEDIA_NOT_FOUND', 'Media asset not found.');
  }

  return new NextResponse(new Uint8Array(full.bytes), {
    status: 200,
    headers: {
      'Content-Type': full.contentType,
      'Content-Length': String(full.bytes.length),
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'private, max-age=60',
    },
  });
}
