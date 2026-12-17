const SHARE_CACHE_NAME = 'snapcat-share-target-v1';
const SHARE_META_URL = '/__snapcat_share_meta__';

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  if (event.request.method === 'POST' && url.pathname === '/share-target') {
    event.respondWith(handleIncomingShare(event.request));
  }
});

async function handleIncomingShare(request) {
  try {
    const formData = await request.formData();
    const sharedFiles = formData
      .getAll('media')
      .filter((entry) => entry && typeof entry !== 'string' && entry.size > 0);

    // Clear any stale share buffer first
    await caches.delete(SHARE_CACHE_NAME);

    if (sharedFiles.length > 0) {
      const cache = await caches.open(SHARE_CACHE_NAME);
      const metadata = [];

      for (let i = 0; i < sharedFiles.length; i += 1) {
        const file = sharedFiles[i];
        const fileKey = `/__snapcat_share_file__/${i}`;

        await cache.put(
          fileKey,
          new Response(file, {
            headers: {
              'Content-Type': file.type || 'application/octet-stream',
            },
          })
        );

        metadata.push({
          key: fileKey,
          name: file.name || `shared-file-${i + 1}`,
          type: file.type || 'application/octet-stream',
          lastModified: file.lastModified || Date.now(),
        });
      }

      await cache.put(
        SHARE_META_URL,
        new Response(JSON.stringify(metadata), {
          headers: { 'Content-Type': 'application/json' },
        })
      );
    }

    return Response.redirect('/?share-target=1', 303);
  } catch {
    return Response.redirect('/', 303);
  }
}