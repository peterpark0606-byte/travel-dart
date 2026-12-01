// public/data/destinations.csv(원본)를 서버 코드에 묶어 읽는다. 원본 파일은 고치지 않는다.
import csvText from "../public/data/destinations.csv";
import { parseDestinations } from "../public/lib/places.js";

export function loadDestinations() {
  return parseDestinations(csvText);
}
