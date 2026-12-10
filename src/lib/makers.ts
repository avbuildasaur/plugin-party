/** Company homepages, keyed by the maker name stored on each plugin. */
const MAKER_HOME: Record<string, string> = {
  FabFilter: "https://www.fabfilter.com",
  "Tokyo Dawn Records": "https://www.tokyodawn.net",
  Softube: "https://www.softube.com",
  "Valhalla DSP": "https://valhalladsp.com",
  Voxengo: "https://www.voxengo.com",
  Soundtoys: "https://www.soundtoys.com",
  Youlean: "https://youlean.co",
  iZotope: "https://www.izotope.com",
  "XLN Audio": "https://www.xlnaudio.com",
  "adieu sounds": "https://adieusounds.com",
  "Fischer Music Club": "https://www.fischermusicclub.com",
  Apple: "https://www.apple.com",
  Waves: "https://www.waves.com",
  Cockos: "https://www.cockos.com",
  oeksound: "https://oeksound.com",
  Cytomic: "https://cytomic.com",
  "Baby Audio": "https://babyaud.io",
  Eventide: "https://www.eventideaudio.com",
  Cableguys: "https://www.cableguys.com",
  Sonnox: "https://www.sonnox.com",
  Arturia: "https://www.arturia.com",
  "Three-Body Tech": "https://www.threebodytech.com",
  Goodhertz: "https://goodhertz.com",
};

export function makerHome(maker: string): string | undefined {
  return MAKER_HOME[maker];
}

/** `https://www.fabfilter.com/` → `fabfilter.com` */
export function cleanUrl(url: string): string {
  return url.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/$/, "");
}
