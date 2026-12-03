import { describe, it, expect } from 'vitest'
import { tableFor, MEASURES, CHANGE, type SavedData } from './figures'
import type { GeoJsonFeatureCollection } from '../../src/index'

// Rows copied from the saved files (demo/public/data/place/), built from ACS
// 5-year tables B01003, B11001, B19013, B25064 and B25077. Earlier-period
// dollars are in 2024 dollars.
const saved: SavedData = {
  periods: ['2015–2019', '2020–2024'],
  measures: ['population', 'households', 'median_household_income', 'median_gross_rent', 'median_home_value'],
  rows: {
    // Minneapolis, MN: every figure published
    '2743000': [420324, 176974, 77021, 1264, 309646, 427246, 192734, 80846, 1371, 362200, 66, 1256, 1037, 16, 3889, 96, 1541, 1824, 20, 4232],
    // Atherton, CA: home value published as "2,000,000+" in both periods
    '0603092': [7168, 2215, null, null, 2461416, 6993, 2227, null, null, 2000000, 62, 113, null, null, null, 21, 126, null, null, null],
    // Bigelow, MN: no home value published for 2020–2024 (too few owner-occupied homes)
    '2705644': [218, 71, 83927, 1046, 72366, 297, 123, 58359, 1545, null, 69, 25, 13881, 309, 42184, 132, 52, 7381, 992, null],
    // Pine Bend, MN: home value published as "10,000-" for 2015–2019
    '2751028': [56, 15, 42152, 572, 12307, 11, 5, 37917, null, null, 20, 11, 24954, 74, null, 8, 4, 23907, null, null],
  },
  or_more: { '0603092': [4, 9] },
  or_less: { '2751028': [4] },
}
const boundaries: GeoJsonFeatureCollection = {
  type: 'FeatureCollection',
  features: Object.keys(saved.rows).map((GEOID) => ({
    type: 'Feature' as const,
    properties: { GEOID, NAME: GEOID },
    geometry: { type: 'Point' as const, coordinates: [0, 0] },
  })),
}
const table = tableFor('place', saved, boundaries, null)
const row = (geoid: string, time: string) => table.rows.find((r) => r.geoid === geoid && r.time === time)!

describe('median home value in the demo', () => {
  it('is the fifth measure, labeled and cited like the others', () => {
    expect(MEASURES.map((m) => m.key)).toEqual(saved.measures)
    const v = table.variables.find((x) => x.key === 'median_home_value')!
    expect(v.label).toBe('Median home value (2024 dollars)')
    expect(v.code).toBe('B25077_001E')
    expect(v.format).toBe('currency')
  })

  it('shows both periods and a change with its margin, like rent', () => {
    expect(row('2743000', '2015–2019').values['median_home_value']).toBe(309646)
    expect(row('2743000', '2020–2024').values['median_home_value']).toBe(362200)
    expect(row('2743000', '2020–2024').margins?.['median_home_value']).toBe(4232)
    const change = row('2743000', CHANGE)
    expect(change.values['median_home_value']).toBeCloseTo(16.97, 2) // 362,200 / 309,646
    expect(change.margins?.['median_home_value']).toBeCloseTo(2.01, 2)
    expect(change.values['median_gross_rent']).toBeCloseTo(8.47, 2)
  })

  it('keeps a top-coded value as a limit and works out no change from it', () => {
    const latest = row('0603092', '2020–2024')
    expect(latest.values['median_home_value']).toBe(2000000)
    expect(latest.openEnded?.['median_home_value']).toBe('or_more')
    expect(latest.margins?.['median_home_value']).toBeNull()
    expect(row('0603092', '2015–2019').openEnded?.['median_home_value']).toBe('or_more')
    const change = row('0603092', CHANGE)
    expect(change.values['median_home_value']).toBeNull()
    expect(change.margins?.['median_home_value']).toBeNull()
    // the other measures of the same place are untouched
    expect(latest.openEnded?.['population']).toBeUndefined()
    expect(change.values['population']).toBeCloseTo(-2.44, 2)
  })

  it('works out no change from a bottom-coded value either', () => {
    expect(row('2751028', '2015–2019').openEnded?.['median_home_value']).toBe('or_less')
    expect(row('2751028', CHANGE).values['median_home_value']).toBeNull()
  })

  it('leaves a missing value missing, with no change', () => {
    expect(row('2705644', '2015–2019').values['median_home_value']).toBe(72366)
    expect(row('2705644', '2020–2024').values['median_home_value']).toBeNull()
    expect(row('2705644', '2020–2024').openEnded).toBeUndefined()
    expect(row('2705644', CHANGE).values['median_home_value']).toBeNull()
    // rent for the same place is still there
    expect(row('2705644', '2020–2024').values['median_gross_rent']).toBe(1545)
  })

  it('reads a tract file, which has one period and no change', () => {
    const tract = tableFor('tract', { periods: ['2020–2024'], measures: saved.measures, rows: { '2743000': [3087, 1295, 80183, 1202, 2000000, 550, 242, 6486, 176, null] }, or_more: { '2743000': [4] } }, boundaries, null)
    expect(tract.rows).toHaveLength(1)
    expect(tract.rows[0].openEnded).toEqual({ median_home_value: 'or_more' })
    expect(tract.timeAxis?.change).toBeUndefined()
  })
})
