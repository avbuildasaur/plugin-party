import { pluginImageUrl } from "./plugin-images";
import type { Category, Daw, FeedItem, Plugin, PriceType, RankEntry, User } from "./types";
import { blankRankings } from "./types";

const DAY = 24 * 60 * 60 * 1000;
/** Fixed clock so the prototype's history doesn't depend on render time. */
export const SEED_NOW = Date.UTC(2026, 11, 9, 18, 0, 0);

function entry(
  pluginId: string,
  elo: number,
  daysAgo: number,
  comparisons: { opponentId: string; won: boolean }[] = [],
): RankEntry {
  const rankedAt = SEED_NOW - daysAgo * DAY;
  return {
    pluginId,
    elo,
    rankedAt,
    comparisons: comparisons.map((comparison) => ({ ...comparison, timestamp: rankedAt })),
  };
}

function plugin(
  id: string,
  name: string,
  maker: string,
  category: Category,
  priceType: PriceType,
  daw: Daw,
  lines: [string, string, string, string],
  ext = "jpg",
): Plugin {
  return {
    id,
    name,
    maker,
    category,
    priceType,
    daw,
    image: pluginImageUrl(id, ext),
    summary: lines.join("\n"),
    url: PLUGIN_URLS[id],
  };
}

const PLUGIN_URLS: Record<string, string> = {
  "pro-q3": "https://www.fabfilter.com/products/pro-q-3-equalizer-plug-in",
  "tdr-nova": "https://www.tokyodawn.net/tdr-nova/",
  saturn2: "https://www.fabfilter.com/products/saturn-2-multiband-distortion-saturation-plug-in",
  "sat-knob": "https://www.softube.com/free-plug-ins",
  "valhalla-room": "https://valhalladsp.com/shop/reverb/valhalla-room/",
  oldskoolverb: "https://www.voxengo.com/product/oldskoolverb/",
  echoboy: "https://www.soundtoys.com/product/echoboy/",
  "valhalla-delay": "https://valhalladsp.com/shop/delay/valhalla-delay/",
  "pro-c2": "https://www.fabfilter.com/products/pro-c-2-compressor-plug-in",
  kotelnikov: "https://www.tokyodawn.net/tdr-kotelnikov/",
  "pro-l2": "https://www.fabfilter.com/products/pro-l-2-brickwall-limiting-plug-in",
  youlean: "https://youlean.co/youlean-loudness-meter/",
  ozone: "https://www.izotope.com/en/products/ozone.html",
  "valhalla-shimmer": "https://valhalladsp.com/shop/reverb/valhalla-shimmer/",
  rc20: "https://www.xlnaudio.com/products/addictive_fx/effect/rc-20_retro_color",
  "adieu-ghost": "https://adieusounds.com/plugins",
  span: "https://www.voxengo.com/product/span/",
  "ghost-limiter": "https://www.fischermusicclub.com",
  "logic-comp": "https://www.apple.com/logic-pro/",
  "waves-comp": "https://www.waves.com/plugins/renaissance-compressor",
  "logic-eq": "https://www.apple.com/logic-pro/",
  "waves-eq": "https://www.waves.com/plugins/renaissance-equalizer",
  "reaper-eq": "https://www.reaper.fm/reaplugs/#reaeq",
  "pro-r2": "https://www.fabfilter.com/products/pro-r-2-reverb-plug-in",
  timeless3: "https://www.fabfilter.com/products/timeless-3-delay-plug-in",
  "pro-mb": "https://www.fabfilter.com/products/pro-mb-multiband-compressor-plug-in",
  decapitator: "https://www.soundtoys.com/product/decapitator/",
  soothe2: "https://oeksound.com/plugins/soothe2/",
  vintageverb: "https://valhalladsp.com/shop/reverb/valhalla-vintage-verb/",
  "the-glue": "https://cytomic.com/glue",
  limiter6: "https://www.tokyodawn.net/tdr-limiter-6-ge/",
  taip: "https://babyaud.io/taip-plugin",
  blackhole: "https://www.eventideaudio.com/plug-ins/blackhole/",
  shaperbox: "https://www.cableguys.com/shaperbox",
  inflator: "https://www.sonnox.com/plugin/oxford-inflator",
  "h-delay": "https://www.waves.com/plugins/h-delay-hybrid-delay",
  plate140: "https://www.arturia.com/products/software-effects/rev-plate140/overview",
  kirchhoff: "https://www.threebodytech.com/en/products/kirchhoffeq",
  vulfcomp: "https://goodhertz.com/vulf-comp/",
  "tdr-prism": "https://www.tokyodawn.net/tdr-prism",
  loudmax: "https://loudmax.blogspot.com/",
  "chow-tape": "https://chowdsp.com/products.html",
  "khs-delay": "https://kilohearts.com/products/delay",
};

export const seedPlugins: Plugin[] = [
  plugin("pro-q3", "FabFilter Pro-Q 3", "FabFilter", "eq", "paid", "all", [
    "The mix and master EQ a lot of records finish on.",
    "Up to 24 bands, with dynamic EQ on every band.",
    "Natural Phase, Linear Phase, and per-band mid/side.",
    "Grab a problem on the spectrum and shape it cleanly.",
  ]),
  plugin("tdr-nova", "TDR Nova", "Tokyo Dawn Records", "eq", "free", "vst", [
    "The free dynamic EQ people install before anything else.",
    "Four bands plus a wideband path, built to stay transparent.",
    "Parallel detection tames harshness without dulling the dry.",
    "Known as the default no-cost dynamic EQ on a vocal or bus.",
  ]),
  plugin("saturn2", "FabFilter Saturn 2", "FabFilter", "saturation", "paid", "all", [
    "Multiband saturation for weight, edge, and sound design.",
    "Each band can be tape, tube, amp, or something harsher.",
    "Modulation per band keeps the drive moving, not static.",
    "Known for color that still sits inside a mix.",
  ]),
  plugin("sat-knob", "Softube Saturation Knob", "Softube", "saturation", "free", "au", [
    "A free one-knob saturator for instant analog-style warmth.",
    "Three tones: Keep High, Neutral, and Keep Low.",
    "Keep High leaves the air; Keep Low leaves the body.",
    "Known as the fastest way to stop a track sounding sterile.",
  ]),
  plugin("valhalla-room", "Valhalla Room", "Valhalla DSP", "reverb", "paid", "all", [
    "A true-stereo algorithmic hall, not a sampled room.",
    "Twelve algorithms, from tight rooms to vast dark halls.",
    "Psychoacoustic space: depth without a washed-out tail.",
    "Known as the clean modern reverb you leave on a send.",
  ]),
  plugin("oldskoolverb", "Voxengo OldSkoolVerb", "Voxengo", "reverb", "free", "all", [
    "Voxengo's free vintage algorithmic reverb.",
    "Pre-delay, space, time, and width build the room.",
    "Damping and a three-band EQ shape the tail.",
    "The free Voxengo reverb. There is no plugin named IR-1.",
  ]),
  plugin("echoboy", "Soundtoys EchoBoy", "Soundtoys", "delay", "paid", "all", [
    "The studio-standard analog and tape echo from Soundtoys.",
    "A stack of classic delay styles, plus saturation and groove.",
    "Repeats can sit behind a vocal or become the hook itself.",
    "Known for musical, slightly dirty echo rather than a clean ping.",
  ]),
  plugin("valhalla-delay", "Valhalla Delay", "Valhalla DSP", "delay", "free", "all", [
    "Tape, bucket-brigade, digital, and pitch delay in one plugin.",
    "Ratio and Quad styles, plus Ghost frequency-shifted feedback.",
    "Diffusion can smear an echo until it becomes a reverb.",
    "Known for vintage grit or modern space without swapping plugins.",
  ]),
  plugin("pro-c2", "FabFilter Pro-C 2", "FabFilter", "compressor", "paid", "all", [
    "The compressor that stays clean or pumps when you ask.",
    "Styles run from transparent vocal leveling to bus glue.",
    "Sidechain, lookahead, and auto-gain are all on one screen.",
    "Known as the workhorse you trust on a vocal, drums, or a mix.",
  ]),
  plugin("kotelnikov", "TDR Kotelnikov", "Tokyo Dawn Records", "compressor", "free", "vst", [
    "A free wideband compressor aimed at transparent glue.",
    "Peak and RMS release keep the hits while evening the body.",
    "It does not try to be colorful, and that is the point.",
    "Known as the mastering-style compressor left on a mix bus.",
  ]),
  plugin("pro-l2", "FabFilter Pro-L 2", "FabFilter", "limiter", "paid", "all", [
    "A true-peak limiter for the loudness stage of a master.",
    "It pushes level while watching inter-sample peaks.",
    "Loudness metering lines up with common streaming targets.",
    "Known for getting loud without the crunch of a cheap maximizer.",
  ]),
  plugin("youlean", "Youlean Loudness Meter 2", "Youlean", "utility", "free", "all", [
    "A free meter for integrated LUFS, short-term, and true peak.",
    "It does not color the audio. It only tells you the numbers.",
    "Presets match common streaming and broadcast targets.",
    "Known as the check you run before you bounce a master.",
  ]),
  plugin("ozone", "iZotope Ozone", "iZotope", "utility", "paid", "all", [
    "iZotope's mastering chain: EQ, dynamics, image, and limit.",
    "Ozone 11 adds Clarity, stem focus, and Master Assistant.",
    "Assistant drafts a starting point; you still make the call.",
    "Known as the all-in-one finish when you want one plugin.",
  ]),
  plugin("valhalla-shimmer", "Valhalla Shimmer", "Valhalla DSP", "reverb", "paid", "all", [
    "An algorithmic reverb with pitch shift in the feedback loop.",
    "The classic sound is an octave up with feedback around half.",
    "That is the Eno and Lanois shimmer, and Valhalla's first plugin.",
    "Bypass the pitch and it is also a large, ordinary hall.",
  ]),
  plugin("rc20", "RC-20", "XLN Audio", "delay", "free", "all", [
    "XLN's retro-color box: noise, wobble, distort, and magnetics.",
    "It is not a straight delay. It ages a track that sounds too new.",
    "Stack a little damage until the part sits with the rest.",
    "Known for tape, vinyl, and old-sampler color on clean audio.",
  ]),
  plugin("adieu-ghost", "adieu ghost", "adieu sounds", "utility", "free", "all", [
    "A free visualizer and meter that sits on the master.",
    "It draws the mix. It does not change the audio.",
    "Thirty-three reactive visuals, plus peak, RMS, crest, and correlation.",
    "Known as a window you leave open while you work.",
  ]),
  plugin("span", "Voxengo SPAN", "Voxengo", "utility", "free", "all", [
    "A free FFT spectrum analyzer for the master or a bus.",
    "Stereo, mid/side, and a second trace for peaks.",
    "True peak, LUFS, K-system, and correlation sit under the graph.",
    "The default free analyzer on a lot of sessions.",
  ]),
  plugin("ghost-limiter", "The Ghost Limiter", "Fischer Music Club", "limiter", "free", "vst", [
    "A free brickwall limiter with a threshold and an output cap.",
    "Link holds the monitor level while you push loudness.",
    "ISP mode watches inter-sample peaks for streaming.",
    "Known for getting loud without flattening the punch.",
  ]),
  plugin("logic-comp", "Logic Compressor", "Apple", "compressor", "paid", "logic", [
    "The compressor already on a Logic channel strip.",
    "Circuit models run from a clean VCA to vintage color.",
    "Sidechain and mix are there when a drum bus needs glue.",
    "Usually the first compressor people try before they buy one.",
  ]),
  plugin("waves-comp", "Waves Renaissance Compressor", "Waves", "compressor", "paid", "all", [
    "Waves' classic compressor, often just called the Waves compressor.",
    "Electro and Opto modes cover fast peaks and slower leveling.",
    "A character knob moves it from clean toward warmer.",
    "A long-time vocal and bus compressor in commercial rooms.",
  ]),
  plugin("logic-eq", "Logic Channel EQ", "Apple", "eq", "paid", "logic", [
    "Logic Pro's stock Channel EQ, eight bands and an analyzer.",
    "Grab the curve, or type a frequency when you already know it.",
    "It is the EQ waiting on every Logic channel.",
    "Many mixes never leave it.",
  ]),
  plugin("waves-eq", "Waves Renaissance EQ", "Waves", "eq", "paid", "all", [
    "The vintage-voiced Waves EQ people mean by Waves EQ.",
    "Broad shelves and bells for tone, not surgical cuts.",
    "A little color compared with a clean digital EQ.",
    "A common first EQ on vocals, guitars, and buses.",
  ]),
  plugin("reaper-eq", "ReaEQ", "Cockos", "eq", "free", "all", [
    "REAPER's stock parametric EQ, and it is free with ReaPlugs.",
    "Start with four bands. Add or remove bands as you need them.",
    "Built for small, careful cuts more than a fancy curve.",
    "The EQ a lot of REAPER sessions never replace.",
  ]),
  plugin("pro-r2", "FabFilter Pro-R 2", "FabFilter", "reverb", "paid", "all", [
    "FabFilter's algorithmic reverb, with a decay you can see.",
    "Spaces run from small rooms to huge halls and plates.",
    "EQ and distance controls keep the tail out of the vocal.",
    "Known as a clean modern reverb with a very clear display.",
  ]),
  plugin("timeless3", "FabFilter Timeless 3", "FabFilter", "delay", "paid", "all", [
    "FabFilter's delay, with tape, analog, and digital styles.",
    "Two delay lines, filters, and a modulation grid.",
    "Feedback can be gentle echoes or a loop you play.",
    "Known for delays you can twist without opening a second plugin.",
  ]),
  plugin("pro-mb", "FabFilter Pro-MB", "FabFilter", "compressor", "paid", "all", [
    "A multiband compressor and expander from FabFilter.",
    "Bands are drawn on the spectrum, not stuck to a crossover list.",
    "Use it to tame a harsh range or lift a dull one.",
    "Known for dynamic control that stays in one frequency pocket.",
  ]),
  plugin("decapitator", "Soundtoys Decapitator", "Soundtoys", "saturation", "paid", "all", [
    "Five analog saturation models, from subtle to rude.",
    "Tone, mix, and the Punish button set how hard it clips.",
    "It is the saturation a lot of mixers put on drums and vocals.",
    "Known for hardware-style grit that still feels musical.",
  ]),
  plugin("soothe2", "oeksound soothe2", "oeksound", "eq", "paid", "all", [
    "A dynamic resonance suppressor, not a static EQ.",
    "It finds harsh or muddy peaks and turns only those down.",
    "Depth and sharpness decide how broad the cut is.",
    "Known for cleaning vocals and harsh mixes without a notch hunt.",
  ]),
  plugin("vintageverb", "Valhalla VintageVerb", "Valhalla DSP", "reverb", "paid", "all", [
    "Valhalla's set of 1970s and 1980s digital reverb colors.",
    "Halls, plates, rooms, and nonlinear spaces, plus a Color era.",
    "1970s is dark and noisy. Now is clean and bright.",
    "Known for vintage digital bloom rather than a natural room.",
  ]),
  plugin("the-glue", "The Glue", "Cytomic", "compressor", "paid", "all", [
    "A model of the classic British console bus compressor.",
    "Smooth glue, with mix, range, and a sidechain high-pass.",
    "Peak clip and oversampling are there when the bus is hot.",
    "Known as the mix-bus compressor that holds a song together.",
  ]),
  plugin("limiter6", "TDR Limiter 6", "Tokyo Dawn Records", "limiter", "free", "all", [
    "A free loudness toolkit: compressor, clipper, and limiters.",
    "Six modules in a row, and you can reorder the first four.",
    "A true-peak and LUFS meter sits at the end of the chain.",
    "Known for loud masters that you can still take apart module by module.",
  ]),
  plugin("taip", "Baby Audio TAIP", "Baby Audio", "saturation", "paid", "all", [
    "A tape machine model aimed at mix tone, not a lo-fi preset.",
    "Drive, glue, and wear add the parts of tape people actually want.",
    "Noise and wear can stay low if you only want the compression.",
    "Known for warmth on drums, bass, and a full mix.",
  ]),
  plugin("blackhole", "Eventide Blackhole", "Eventide", "reverb", "paid", "all", [
    "Eventide's huge, modulated reverb for unnatural space.",
    "Feedback and gravity stretch a tail far past a real room.",
    "It can be a wash behind a vocal or the whole sound.",
    "Known for cinematic, sci-fi reverb rather than a small hall.",
  ]),
  plugin("shaperbox", "Cableguys ShaperBox 3", "Cableguys", "utility", "paid", "all", [
    "Volume, filter, pan, and width drawn as shapes over time.",
    "Use it for tremolo, ducking, wobbles, and rhythmic gates.",
    "Each shaper is a lane you can turn on by itself.",
    "Known for movement that a static plugin cannot draw.",
  ]),
  plugin("inflator", "Sonnox Oxford Inflator", "Sonnox", "utility", "paid", "all", [
    "A loudness processor that adds density without a limiter curve.",
    "Effect and curve decide how hyped the midrange feels.",
    "It does not brickwall. Pair it with a limiter if you need a ceiling.",
    "Known for making a mix sound bigger with one knob.",
  ]),
  plugin("h-delay", "Waves H-Delay", "Waves", "delay", "paid", "all", [
    "A digital delay with analog-style filtering and modulation.",
    "Lo-fi mode darkens repeats the way an old unit would.",
    "Ping-pong and tempo sync cover the usual delay jobs.",
    "A common delay when EchoBoy is more than you need.",
  ]),
  plugin("plate140", "Arturia Rev PLATE-140", "Arturia", "reverb", "paid", "all", [
    "A plate reverb based on the EMT 140.",
    "Decay, damp, and pre-delay cover the classic plate moves.",
    "It is bright and dense, the way a metal plate is.",
    "Known as a vocal plate that sits in front of a hall.",
  ]),
  plugin("kirchhoff", "Kirchhoff EQ", "Three-Body Tech", "eq", "paid", "all", [
    "A precise EQ with dynamic bands and a lot of phase modes.",
    "Minimum, analog, and linear phase, plus per-band mid/side.",
    "Grab a resonance on the spectrum the way you would in Pro-Q.",
    "Known as a surgical EQ people compare with FabFilter.",
  ]),
  plugin("vulfcomp", "Goodhertz Vulf Compressor", "Goodhertz", "compressor", "paid", "all", [
    "A colorful compressor inspired by a funky studio chain.",
    "It pumps and thickens more than it stays invisible.",
    "Mix and sidechain let you keep the dry punch.",
    "Known for drums and bass that should feel played, not leveled.",
  ]),
  plugin("tdr-prism", "TDR Prism", "Tokyo Dawn Records", "utility", "free", "all", [
    "A free spectrum analyzer built around how people actually hear.",
    "Weighting, smoothing, and masking show what is fighting in the mix.",
    "Compare the track, a sidechain, or another Prism in the same session.",
    "The free Tokyo Dawn analyzer for checking a mix, not just a peak.",
  ]),
  plugin("loudmax", "LoudMax", "Thomas Mundt", "limiter", "free", "all", [
    "A free look-ahead brickwall limiter with two sliders.",
    "Threshold pushes loudness. Output holds the ceiling.",
    "ISP mode watches inter-sample peaks so the file stays clean.",
    "Known as the tiny free limiter people leave on a master.",
  ]),
  plugin("chow-tape", "Chow Tape Model", "ChowDSP", "saturation", "free", "all", [
    "A free physical model of reel-to-reel tape.",
    "Bias, drive, and saturation go from warm to worn-out.",
    "Wow, flutter, and degradation are separate, not one knob.",
    "The open-source tape plugin people use when they want it free.",
  ]),
  plugin("khs-delay", "kHs Delay", "Kilohearts", "delay", "free", "all", [
    "A free delay from the Kilohearts Essentials bundle.",
    "Time can run free or lock to the session tempo.",
    "Tone, feedback, ducking, and bounce shape the repeats.",
    "The small free delay people drop on a vocal or a synth.",
  ]),
];

function ladder(ids: string[], daysAgo: number, baseElo = 1700): RankEntry[] {
  return ids.map((id, index) =>
    entry(
      id,
      baseElo - index * 160,
      daysAgo + index,
      ids
        .filter((other) => other !== id)
        .map((opponentId) => ({ opponentId, won: ids.indexOf(id) < ids.indexOf(opponentId) })),
    ),
  );
}

function withRanks(partial: Partial<User["rankings"]>): User["rankings"] {
  return { ...blankRankings(), ...partial };
}

export const seedUsers: User[] = [
  {
    id: "ankit",
    name: "Ankit",
    email: "ankit@plugin.party",
    friends: ["alexis"],
    followedPlugins: ["valhalla-room", "pro-q3"],
    streak: { current: 4, longest: 9, lastDate: "2026-12-09" },
    rankings: withRanks({
      utility: ladder(["adieu-ghost", "span", "youlean", "tdr-prism"], 1),
      limiter: ladder(["pro-l2", "ghost-limiter", "limiter6", "loudmax"], 1),
      compressor: ladder(["logic-comp", "waves-comp", "pro-c2", "kotelnikov"], 2),
      eq: ladder(["logic-eq", "waves-eq", "reaper-eq", "tdr-nova"], 1),
      reverb: ladder(["valhalla-shimmer", "valhalla-room", "vintageverb", "oldskoolverb"], 2),
      delay: ladder(["echoboy", "valhalla-delay", "h-delay", "khs-delay"], 3),
      saturation: ladder(["saturn2", "sat-knob", "decapitator", "chow-tape"], 2),
    }),
  },
  {
    id: "alexis",
    name: "Alexis",
    email: "alexis@plugin.party",
    friends: ["ankit"],
    followedPlugins: ["saturn2"],
    streak: { current: 5, longest: 8, lastDate: "2026-12-09" },
    rankings: withRanks({
      utility: ladder(["span", "youlean", "adieu-ghost", "tdr-prism"], 1, 1680),
      limiter: ladder(["limiter6", "pro-l2", "ghost-limiter", "loudmax"], 2, 1660),
      compressor: ladder(["pro-c2", "waves-comp", "logic-comp", "kotelnikov"], 1, 1690),
      eq: ladder(["waves-eq", "reaper-eq", "logic-eq", "tdr-nova"], 2, 1670),
      reverb: ladder(["valhalla-room", "vintageverb", "valhalla-shimmer", "oldskoolverb"], 1, 1710),
      delay: ladder(["valhalla-delay", "h-delay", "echoboy", "khs-delay"], 3, 1640),
      saturation: ladder(["decapitator", "saturn2", "sat-knob", "chow-tape"], 2, 1650),
    }),
  },
];

export const seedFeed: FeedItem[] = [
  {
    id: "feed-ankit-ghost",
    userId: "ankit",
    pluginId: "adieu-ghost",
    category: "utility",
    rank: 1,
    timestamp: SEED_NOW - 1 * DAY,
  },
  {
    id: "feed-alexis-room",
    userId: "alexis",
    pluginId: "valhalla-room",
    category: "reverb",
    rank: 1,
    timestamp: SEED_NOW - 1 * DAY - 2 * 60 * 60 * 1000,
  },
  {
    id: "feed-ankit-logic-eq",
    userId: "ankit",
    pluginId: "logic-eq",
    category: "eq",
    rank: 1,
    timestamp: SEED_NOW - 2 * DAY,
  },
  {
    id: "feed-alexis-span",
    userId: "alexis",
    pluginId: "span",
    category: "utility",
    rank: 1,
    timestamp: SEED_NOW - 2 * DAY - 3 * 60 * 60 * 1000,
  },
];
