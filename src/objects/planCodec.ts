import { StreetNetwork } from './streetNetwork'

// A compact, exact form of a city plan. Plans are plain object graphs with a
// few hundred thousand small records of a few dozen shapes, and later steps
// rely on shared identity (a place points at the very building in the list),
// so records are numbered, grouped by shape and stored as columns.
//
// Layout: [u32 header bytes][header JSON][padding][f64 numbers]

type Column = { n: 1 } | { r: number[] } | { v: unknown[] }
type Shape = { keys: string[] | null; count: number; columns: Column[]; lengths?: number[] }
type Header = { shapes: Shape[]; numbers: number; root: number; networks: [number, number, number][] }

const TAGS = [undefined, null, true, false] as const

export function encodePlan(root: object): Uint8Array {
  const ids = new Map<object, number>(), records: object[] = [], shapeOf: number[] = []
  const shapes: { keys: string[] | null; members: number[] }[] = [], byKey = new Map<string, number>()
  const networks: [number, number, number][] = []
  const visit = (value: unknown) => {
    if (typeof value === 'function') throw Error('A plan cannot hold a function')
    if (value === null || typeof value !== 'object' || ids.has(value)) return
    const id = records.length
    ids.set(value, id); records.push(value); shapeOf.push(-1)
    if (value instanceof StreetNetwork) {
      visit(value.streets); networks.push([id, ids.get(value.streets)!, value.radius]); return
    }
    const prototype = Object.getPrototypeOf(value)
    if (prototype !== Object.prototype && prototype !== Array.prototype) throw Error(`A plan cannot hold a ${prototype?.constructor?.name}`)
    const keys = Array.isArray(value) ? null : Object.keys(value), name = keys ? keys.join('\n') : ' array'
    let shape = byKey.get(name)
    if (shape === undefined) { byKey.set(name, shape = shapes.length); shapes.push({ keys, members: [] }) }
    shapes[shape].members.push(id); shapeOf[id] = shape
    for (const child of Array.isArray(value) ? value : Object.values(value)) visit(child)
  }
  visit(root)
  const numbers: number[] = []
  const column = (values: unknown[]): Column => {
    if (values.every(v => typeof v === 'number')) { for (const v of values) numbers.push(v as number); return { n: 1 } }
    if (values.every(v => v !== null && typeof v === 'object')) {
      let last = 0
      return { r: values.map(v => { const id = ids.get(v as object)!, delta = id - last; last = id; return delta }) }
    }
    // Mixed: numbers and references are wrapped, constants are tags.
    return { v: values.map(v => typeof v === 'string' ? v : typeof v === 'number' ? (numbers.push(v), 4)
      : v !== null && typeof v === 'object' ? [ids.get(v)!] : TAGS.indexOf(v as never)) }
  }
  const out: (Shape & { ids: number[] })[] = shapes.map(({ keys, members }) => {
    let last = 0
    const deltas = members.map(id => { const d = id - last; last = id; return d })
    if (keys) return { keys, count: members.length, ids: deltas, columns: keys.map(k => column(members.map(id => (records[id] as Record<string, unknown>)[k]))) }
    return { keys, count: members.length, ids: deltas, lengths: members.map(id => (records[id] as unknown[]).length),
      columns: [column(members.flatMap(id => records[id] as unknown[]))] }
  })
  const header = new TextEncoder().encode(JSON.stringify({ shapes: out, numbers: numbers.length, root: ids.get(root)!, networks, records: records.length }))
  const start = (4 + header.length + 7) & ~7, bytes = new Uint8Array(start + numbers.length * 8)
  new DataView(bytes.buffer).setUint32(0, header.length, true)
  bytes.set(header, 4)
  bytes.set(new Uint8Array(Float64Array.from(numbers).buffer), start)
  return bytes
}

export function decodePlan<T>(bytes: Uint8Array): T {
  const length = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0, true)
  const header = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + length))) as Header & { records: number; shapes: (Shape & { ids: number[] })[] }
  const start = (4 + length + 7) & ~7
  const numbers = new Float64Array(bytes.slice(start, start + header.numbers * 8).buffer)
  const records: unknown[] = new Array(header.records)
  for (const shape of header.shapes) {
    let id = 0
    shape.ids = shape.ids.map(delta => id += delta)
    // Copying one template per shape keeps key order and a single layout.
    const template = shape.keys && Object.fromEntries(shape.keys.map(k => [k, undefined]))
    const make = template ? () => ({ ...template }) : () => []
    for (const id of shape.ids) records[id] = make()
  }
  const networkIds = new Set(header.networks.map(([id]) => id))
  let cursor = 0
  const pending: (() => void)[] = []
  const reader = (column: Column): (assign: (value: unknown) => void) => void => {
    if ('n' in column) return assign => assign(numbers[cursor++])
    let i = 0, id = 0
    if ('r' in column) return assign => { id += column.r[i++]; const at = id; if (networkIds.has(at)) pending.push(() => assign(records[at])); else assign(records[at]) }
    return assign => {
      const v = column.v[i++]
      if (typeof v === 'string') assign(v)
      else if (v === 4) assign(numbers[cursor++])
      else if (Array.isArray(v)) { const at = v[0] as number; if (networkIds.has(at)) pending.push(() => assign(records[at])); else assign(records[at]) }
      else assign(TAGS[v as number])
    }
  }
  for (const shape of header.shapes) {
    if (shape.keys) shape.keys.forEach((key, k) => {
      const read = reader(shape.columns[k])
      for (const id of shape.ids) { const record = records[id] as Record<string, unknown>; read(value => { record[key] = value }) }
    })
    else {
      const read = reader(shape.columns[0])
      shape.ids.forEach((id, i) => { const list = records[id] as unknown[]; for (let j = 0; j < shape.lengths![i]; j++) read(value => { list[j] = value }) })
    }
  }
  for (const [id, streets, radius] of header.networks) records[id] = new StreetNetwork(records[streets] as never, radius)
  for (const assign of pending) assign()
  return records[header.root] as T
}
