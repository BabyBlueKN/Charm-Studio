export function grams(volumeMm3: number, densityGcm3: number) {
  return volumeMm3 * densityGcm3 / 1000;
}

export function cost(weight: number, price: string) {
  return price.trim() && Number.isFinite(+price) && +price >= 0 ? weight * +price / 1000 : null;
}

export function paperSize(width: number, height: number) {
  return { width: width + 'mm', height: height + 'mm', viewBox: '0 0 ' + width + ' ' + height };
}

export interface Drawing {
  width: number;
  height: number;
  edge: string;
  detail: string;
}
