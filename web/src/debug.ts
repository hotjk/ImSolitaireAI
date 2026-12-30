const SCENARIOS: Record<string, string> = {
  faceup: "faceup",
  open: "faceup",
  all: "faceup",
  last: "last",
  lastcard: "last",
  collect: "collect",
  auto: "collect",
  one: "one",
  onecard: "one",
  win: "win",
  bonus: "win",
};

export interface DebugLaunch {
  scenario: string;
  seedValue: number;
}

export function parseDebugLaunch(search = window.location.search): DebugLaunch {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const debug = (params.get("debug") ?? "").toLowerCase();
  const scenario = SCENARIOS[debug] ?? "";
  const rawSeed = params.get("seed");
  let seedValue = -1;
  if (rawSeed !== null && /^-?\d+$/.test(rawSeed.trim())) {
    seedValue = Number.parseInt(rawSeed, 10);
  }
  return { scenario, seedValue };
}

export function shouldAutostart(launch: DebugLaunch): boolean {
  return launch.scenario !== "" || launch.seedValue >= 0;
}
