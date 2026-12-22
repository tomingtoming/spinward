import { expect, test } from 'bun:test'

import { defaultDepthMode, nextDepthMode, resolveDepthMode } from './depthMode'

test('defaults to log depth', () => {
  expect(resolveDepthMode(null, null)).toBe('log')
})

test('persisted choice is used when no URL param is set', () => {
  expect(resolveDepthMode(null, 'plain')).toBe('plain')
  expect(resolveDepthMode(null, 'log')).toBe('log')
})

test('URL param wins over the persisted choice', () => {
  expect(resolveDepthMode('plain', 'log')).toBe('plain')
  expect(resolveDepthMode('log', 'plain')).toBe('log')
})

test('unrecognized values fall through', () => {
  expect(resolveDepthMode('float', null)).toBe('log')
  expect(resolveDepthMode('', 'linear')).toBe('log')
  expect(resolveDepthMode('garbage', 'plain')).toBe('plain')
})

test('reversed is accepted from the URL and from storage', () => {
  expect(resolveDepthMode('reversed', null)).toBe('reversed')
  expect(resolveDepthMode(null, 'reversed')).toBe('reversed')
})

test('the headset browser defaults to reversed; a stored or URL choice still wins', () => {
  expect(defaultDepthMode(true)).toBe('reversed')
  expect(defaultDepthMode(false)).toBe('log')
  expect(resolveDepthMode(null, null, 'reversed')).toBe('reversed')
  expect(resolveDepthMode(null, 'log', 'reversed')).toBe('log')
  expect(resolveDepthMode('plain', 'log', 'reversed')).toBe('plain')
})

test('the wrist toggle cycles through all three modes', () => {
  expect(nextDepthMode('log')).toBe('plain')
  expect(nextDepthMode('plain')).toBe('reversed')
  expect(nextDepthMode('reversed')).toBe('log')
})
