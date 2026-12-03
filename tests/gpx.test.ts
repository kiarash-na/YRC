import { describe, expect, it } from "vitest";

import { lineLengthKm, parseGpx, simplifyLine, type LngLat } from "@/lib/gpx";

const gpx = (body: string) =>
  `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="test" xmlns="http://www.topografix.com/GPX/1/1">${body}</gpx>`;

const trkpt = (lat: number | string, lon: number | string, extra = "") =>
  `<trkpt lat="${lat}" lon="${lon}"${extra}><ele>34</ele><time>2026-11-01T07:00:00Z</time></trkpt>`;

describe("parseGpx", () => {
  it("reads track points as [lng, lat] (GeoJSON order)", () => {
    const xml = gpx(`<trk><name>Loop</name><trkseg>${trkpt(52.52, 13.405)}${trkpt(52.53, 13.41)}</trkseg></trk>`);
    expect(parseGpx(xml)).toEqual([
      [13.405, 52.52],
      [13.41, 52.53],
    ]);
  });

  it("accepts single quotes, attribute order, spacing, case and self-closing tags", () => {
    const xml = gpx(
      `<trk><trkseg><trkpt lon='13.4' lat='52.5'/><TRKPT LAT = "52.6"  LON = "13.5" /><trkpt\nlat="52.7"\nlon="13.6"></trkpt></trkseg></trk>`,
    );
    expect(parseGpx(xml)).toEqual([
      [13.4, 52.5],
      [13.5, 52.6],
      [13.6, 52.7],
    ]);
  });

  it("falls back to route points, ignores waypoints, prefers a real track", () => {
    const rte = `<rte><rtept lat="1" lon="2"/><rtept lat="3" lon="4"/></rte>`;
    const wpt = `<wpt lat="50" lon="10"><name>Start</name></wpt>`;
    expect(parseGpx(gpx(wpt + rte))).toEqual([
      [2, 1],
      [4, 3],
    ]);
    // One track point isn't a line: the route wins.
    expect(parseGpx(gpx(`<trk><trkseg>${trkpt(9, 9)}</trkseg></trk>${rte}`))).toEqual([
      [2, 1],
      [4, 3],
    ]);
    // Two or more track points: the track wins.
    expect(parseGpx(gpx(`<trk><trkseg>${trkpt(9, 9)}${trkpt(8, 8)}</trkseg></trk>${rte}`))).toEqual([
      [9, 9],
      [8, 8],
    ]);
  });

  it("does not confuse similar tag names", () => {
    expect(parseGpx(gpx(`<trkpts lat="1" lon="1"/><trkptx lat="2" lon="2"/><rteptz lat="3" lon="3"/>`))).toEqual([]);
  });

  it("skips points with missing, blank, non-numeric or out-of-range coordinates", () => {
    const xml = gpx(
      "<trk><trkseg>" +
        [
          `<trkpt lat="52.5"/>`,
          `<trkpt lon="13.4"/>`,
          trkpt("", "13.4"),
          trkpt(" ", " "), // Number(" ") is 0 — must not become Null Island
          trkpt("abc", "13.4"),
          trkpt("NaN", "13.4"),
          trkpt("Infinity", "13.4"),
          trkpt(91, 13.4),
          trkpt(-90.0001, 13.4),
          trkpt(52.5, 180.5),
          trkpt(52.5, -181),
          trkpt(90, 180),
          trkpt(-90, -180),
          trkpt(0, 0),
        ].join("") +
        "</trkseg></trk>",
    );
    expect(parseGpx(xml)).toEqual([
      [180, 90],
      [-180, -90],
      [0, 0],
    ]);
  });

  it("returns [] for empty, non-GPX and malformed input without throwing", () => {
    for (const input of [
      "",
      "not xml at all",
      "<gpx>",
      gpx(""),
      "<trkpt lat=1 lon=2>", // unquoted attributes aren't GPX
      `<trkpt lat="52.5" lon="13.4"`, // never closed
      "<<<<>>>>",
      "\u0000￿",
    ]) {
      expect(() => parseGpx(input)).not.toThrow();
      expect(parseGpx(input)).toEqual([]);
    }
  });

  it("stays linear on adversarial input (broken 4 MB upload)", () => {
    // Thousands of unclosed tags used to re-scan the rest of the file each
    // (quadratic). The admin form caps uploads at 4 MB.
    const hostile = "<trkpt lat=\"1\" lon=\"2\" ".repeat(4 * 1024 * 1024 / 24);
    const started = performance.now();
    expect(parseGpx(hostile)).toEqual([]);
    expect(performance.now() - started).toBeLessThan(2000);
  });

  it("parses a large real-shaped file quickly", () => {
    const points = Array.from({ length: 50_000 }, (_, i) => trkpt(52 + i * 1e-5, 13 + Math.sin(i / 50) * 1e-3)).join("");
    const started = performance.now();
    const line = parseGpx(gpx(`<trk><trkseg>${points}</trkseg></trk>`));
    expect(line).toHaveLength(50_000);
    expect(performance.now() - started).toBeLessThan(3000);
  });
});

describe("lineLengthKm", () => {
  it("is 0 for empty and single-point lines", () => {
    expect(lineLengthKm([])).toBe(0);
    expect(lineLengthKm([[13.4, 52.5]])).toBe(0);
  });

  it("measures great-circle distance", () => {
    // One degree of latitude ≈ 111.19 km on a 6371 km sphere.
    expect(lineLengthKm([[13.4, 52], [13.4, 53]])).toBeCloseTo(111.19, 1);
    // One degree of longitude at the equator, too.
    expect(lineLengthKm([[0, 0], [1, 0]])).toBeCloseTo(111.19, 1);
    // There and back doubles it.
    expect(lineLengthKm([[0, 0], [0, 1], [0, 0]])).toBeCloseTo(222.39, 1);
    // Across the antimeridian is the short way round.
    expect(lineLengthKm([[179.5, 0], [-179.5, 0]])).toBeCloseTo(111.19, 1);
  });
});

describe("simplifyLine", () => {
  it("keeps short lines and rounds to 6 decimals", () => {
    expect(simplifyLine([])).toEqual([]);
    expect(simplifyLine([[13.123456789, 52.987654321]])).toEqual([[13.123457, 52.987654]]);
    expect(simplifyLine([[0, 0], [1, 1]])).toEqual([[0, 0], [1, 1]]);
  });

  it("drops collinear points and keeps the corners and both ends", () => {
    const line: LngLat[] = [
      [0, 0],
      [0.001, 0],
      [0.002, 0],
      [0.003, 0], // corner
      [0.003, 0.001],
      [0.003, 0.002],
    ];
    expect(simplifyLine(line)).toEqual([
      [0, 0],
      [0.003, 0],
      [0.003, 0.002],
    ]);
  });

  it("keeps wiggles above ~1 m and drops jitter below it", () => {
    const jitter: LngLat[] = [[0, 0], [0.0005, 0.000001], [0.001, 0]]; // ~0.1 m off the line
    expect(simplifyLine(jitter)).toHaveLength(2);
    const detour: LngLat[] = [[0, 0], [0.0005, 0.0002], [0.001, 0]]; // ~22 m off the line
    expect(simplifyLine(detour)).toHaveLength(3);
  });

  it("caps a long track at 1500 points and keeps its ends", () => {
    // A 10-hour ultra at one GPS fix per second (~36k points): a seeded
    // random walk with drift — far more detail than 1500 points hold.
    let seed = 42;
    const random = () => ((seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31) / 2 ** 31) - 0.5;
    const line: LngLat[] = [[13.4, 52.5]];
    for (let i = 1; i < 36_000; i++) {
      const [lng, lat] = line[i - 1];
      line.push([lng + 3e-5 + random() * 1e-4, lat + Math.sin(i / 900) * 3e-5 + random() * 1e-4]);
    }
    const started = performance.now();
    const out = simplifyLine(line);
    expect(performance.now() - started).toBeLessThan(4000);
    expect(out.length).toBeLessThanOrEqual(1500);
    expect(out.length).toBeGreaterThan(100);
    const round = ([lng, lat]: LngLat) => [Math.round(lng * 1e6) / 1e6, Math.round(lat * 1e6) / 1e6];
    expect(out[0]).toEqual(round(line[0]));
    expect(out.at(-1)).toEqual(round(line.at(-1)!));
    // Still the same route: the simplified length is close to the original.
    expect(lineLengthKm(out) / lineLengthKm(line)).toBeGreaterThan(0.5);
  });

  it("keeps the start of a closed loop", () => {
    const loop: LngLat[] = [[0, 0], [0.01, 0], [0.01, 0.01], [0, 0.01], [0, 0]];
    const out = simplifyLine(loop);
    expect(out[0]).toEqual([0, 0]);
    expect(out.at(-1)).toEqual([0, 0]);
    expect(out).toHaveLength(5);
  });
});
