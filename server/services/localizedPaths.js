export function isLocalizedPath(path) {
  return (
    path === '/' ||
    path === '/privacy' ||
    path === '/rooms' ||
    path === '/create' ||
    path === '/quests' ||
    path === '/trails' ||
    path === '/tags' ||
    path === '/archive' ||
    path === '/about' ||
    path === '/archive/best-of' ||
    path === '/support' ||
    path === '/random' ||
    path === '/random-writer' ||
    path === '/login' ||
    path === '/dashboard' ||
    path === '/dashboard/profile/preview' ||
    path === '/dashboard/blocks' ||
    path === '/dashboard/stats' ||
    path === '/dashboard/starred-rooms' ||
    path === '/forest' ||
    path === '/forest/about' ||
    path === '/forest/writing' ||
    path === '/signup' ||
    path === '/verify-email' ||
    path === '/forgot-password' ||
    path === '/reset-password' ||
    path === '/search' ||
    path === '/discover/surprise' ||

    // user profiles
    /^\/users\/[^/]+$/.test(path) ||
    // user block list
    /^\/users\/[^/]+\/blocks\/?$/.test(path) ||

    // quest directory, details, and leaderboards
    /^\/quests\/[^/]+\/?$/.test(path) ||
    /^\/quests\/[^/]+\/leaderboard\/?$/.test(path) ||

    // reading trail directory and details
    /^\/trails\/[^/]+\/?$/.test(path) ||

    // room archive, index, create-block
    /^\/rooms\/[^/]+\/archive$/.test(path) ||
    /^\/rooms\/[^/]+\/index$/.test(path) ||
    /^\/rooms\/[^/]+\/blocks\/new$/.test(path) ||

    // room home
    /^\/rooms\/[^/]+\/?$/.test(path) ||

    // month index
    /^\/archive\/\d{4}\/\d{1,2}$/.test(path) ||
    /^\/rooms\/[^/]+\/archive\/\d{4}\/\d{1,2}$/.test(path) ||

    // day view
    /^\/archive\/\d{4}\/\d{1,2}\/\d{1,2}$/.test(path) ||
    /^\/rooms\/[^/]+\/archive\/\d{4}\/\d{1,2}\/\d{1,2}$/.test(path) ||

    // best-of
    /^\/rooms\/[^/]+\/archive\/best-of$/.test(path) ||

    // tag pages
    /^\/tags\/[^/]+$/.test(path)
  );
}
