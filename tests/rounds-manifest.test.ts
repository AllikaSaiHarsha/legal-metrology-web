import { describe, expect, it } from "vitest";
import { parseManifest } from "../src/lib/rounds/inspections";

const image = { id:"11111111-1111-4111-8111-111111111111", label:"Front", mime:"image/png",
 sha256:"a".repeat(64), byteLength:64 };

describe("Rounds upload contracts",()=>{
 it("keeps ordered evidence and checksums",()=>{
  const back={...image,id:"22222222-2222-4222-8222-222222222222",label:"Back"};
  expect(parseManifest([image,back])).toEqual([image,back]);
 });
 it("rejects an invalid or duplicate photo",()=>{
  expect(()=>parseManifest([image,image])).toThrow("duplicate");
  expect(()=>parseManifest([{...image,sha256:"a"}])).toThrow("checksum");
  expect(()=>parseManifest([{...image,byteLength:0}])).toThrow("limit");
  expect(()=>parseManifest([{...image,mime:"image/svg+xml"}])).toThrow("JPEG");
 });
});
