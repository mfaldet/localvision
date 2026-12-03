/**
 * Turns the figures saved with the page (see scripts/build-demo-data.py)
 * into the table the map and charts read.
 */
import { percentChangeBetween } from '../../src/index'
import type { DataRow, DataTable, GeoJsonFeatureCollection, OpenEnded } from '../../src/index'

export type Level = 'county' | 'place' | 'tract'
/**
 * For each area: the estimates for each period in measure order, then the
 * margins of error the same way. `or_more` and `or_less` list, for an area,
 * the positions in its row of figures the Census Bureau published only as a
 * limit ("2,000,000+", "10,000-").
 */
export interface SavedData {
  periods: string[]
  measures: string[]
  rows: Record<string, (number | null)[]>
  or_more?: Record<string, number[]>
  or_less?: Record<string, number[]>
}
export type ScaleSet = Record<string, { breaks: number[]; changeBreaks?: number[] }>

const LEVEL_WORDS: Record<Level, string> = { county: 'counties', place: 'cities and towns', tract: 'census tracts' }
export const CHANGE = 'Change'
const COUNTY_CHANGE_NOTES = {
  population:
    'County population has no margin of error, so every difference is shown as a change. The two periods also start from different census counts (2010 and 2020). Do not read small differences as real.',
}

export const MEASURES = [
  { key: 'population', code: 'B01003_001E', label: 'Population', format: 'number', category: 'community' },
  { key: 'households', code: 'B11001_001E', label: 'Households', format: 'number', category: 'community' },
  { key: 'median_household_income', code: 'B19013_001E', label: 'Median household income (2024 dollars)', format: 'currency', category: 'economy' },
  { key: 'median_gross_rent', code: 'B25064_001E', label: 'Median gross rent (2024 dollars)', format: 'currency', category: 'housing' },
  { key: 'median_home_value', code: 'B25077_001E', label: 'Median home value (2024 dollars)', format: 'currency', category: 'housing' },
] as const

/** Which of an area's figures are limits, by position in its row. */
function openEndedAt(saved: SavedData, geoid: string): Map<number, OpenEnded> {
  const at = new Map<number, OpenEnded>()
  for (const i of saved.or_more?.[geoid] ?? []) at.set(i, 'or_more')
  for (const i of saved.or_less?.[geoid] ?? []) at.set(i, 'or_less')
  return at
}

/**
 * Percentage change from the first period to the second for every measure,
 * with its margin of error. No change is given when either figure is
 * missing or is a limit such as "$2,000,000+".
 */
function changeBetween(measures: string[], v: (number | null)[], open: Map<number, OpenEnded>): Pick<DataRow, 'values' | 'margins'> {
  const n = measures.length
  const values: Record<string, number | null> = {}
  const margins: Record<string, number | null> = {}
  measures.forEach((m, i) => {
    // dollar figures are already in the same year's dollars
    const r = percentChangeBetween(
      { value: v[i], margin: v[2 * n + i], openEnded: open.get(i) },
      { value: v[n + i], margin: v[3 * n + i], openEnded: open.get(n + i) },
    )
    values[m] = r ? r.change : null
    margins[m] = r ? r.margin : null
  })
  return { values, margins }
}

export function tableFor(level: Level, saved: SavedData, boundaries: GeoJsonFeatureCollection, scales: ScaleSet | null): DataTable {
  const n = saved.measures.length
  const rows: DataRow[] = []
  for (const f of boundaries.features) {
    const geoid = String(f.properties?.['GEOID'] ?? '')
    const values = saved.rows[geoid]
    if (!values) continue
    const name = f.properties?.['NAME'] as string | undefined
    const periods = saved.periods.length
    const open = openEndedAt(saved, geoid)
    saved.periods.forEach((period, p) => {
      const row: Record<string, number | null> = {}
      const margins: Record<string, number | null> = {}
      const openEnded: Record<string, OpenEnded> = {}
      saved.measures.forEach((m, i) => {
        row[m] = values[p * n + i] ?? null
        margins[m] = values[(periods + p) * n + i] ?? null
        const side = open.get(p * n + i)
        if (side) openEnded[m] = side
      })
      rows.push({ geoid, name, values: row, margins, ...(open.size ? { openEnded } : {}), time: period })
    })
    if (periods === 2) rows.push({ geoid, name, ...changeBetween(saved.measures, values, open), time: CHANGE })
  }
  const comparable = saved.periods.length === 2
  return {
    variables: MEASURES.filter((m) => saved.measures.includes(m.key)).map((m) => ({ ...m })),
    rows,
    meta: {
      source: 'U.S. Census Bureau, American Community Survey 5-year estimates',
      geographyLevel: level,
      ...(scales ? { fixedScale: { label: 'All US', description: `Colors follow all US ${LEVEL_WORDS[level]}: each step is 5% of them, so a color means the same in every place you look at.`, scales } } : {}),
    },
    timeAxis: {
      // The change comes last, so levels that have it open on it
      times: comparable ? [...saved.periods, CHANGE] : saved.periods,
      label: comparable ? 'Survey period' : 'Tracts were redrawn in 2020, so only the latest period is shown.',
      ...(comparable ? { change: { time: CHANGE, ...(level === 'county' ? { notes: COUNTY_CHANGE_NOTES } : {}) } } : {}),
    },
  }
}
