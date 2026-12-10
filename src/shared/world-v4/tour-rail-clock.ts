/** Lossless timetable coordinates from buildTownRailRoute. The historic
 * Q1 capture rounds to 4 decimals, inappropriate for an epoch-based cycle. */
export const tourRailClock=Object.freeze({
  length:2069.4293861322944,
  distances:Object.freeze({'coaster-station':0,'railway-station':96.84521757761968,'north-ridge-station':341.5068198789747,'forest-station':533.4982161293435,'mirror-lake-station':803.6454020037563,market:1095.880093641486,plaza:1231.8032060311275,memorial:1330.3474625136178,'lake-station':1585.2032982441958,'ice-castle':1731.3206440630606,'hot-spring':1979.3803241741566} as Readonly<Record<string,number>>),
});
