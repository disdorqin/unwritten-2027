// The installed Muse switcher expects the same exact marker for old and new
// production modes. Keep the isolated candidate distinguishable by default.
export function v4HealthMarker(env: Readonly<Record<string,string|undefined>>): string {
  if (env.UW4_MOUNTED_RELEASE !== 'on') return 'v4-slice ja02 ' + env.JA02_TAG;
  const sha = env.JA02_TAG;
  if (!sha || !/^[a-f0-9]{40}$/.test(sha) || env.TOWN_RELEASE !== sha ||
      env.PRESENCE_SECURE_GUEST_COOKIE !== 'on' || env.PRESENCE_HOST !== '127.0.0.1' ||
      env.UW4_PREPARATION_ONLY === 'on' || env.UW4_CANDIDATE_PREPARE === 'on')
    throw Error('Mounted 4.0 requires a matching immutable release, secure guest cookies, loopback and an ordinary entry');
  return 'town-preview ' + sha;
}
