import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { contractModel } from '../codegen/contract-model.js';
import { renderSwift, swiftCase } from '../codegen/swift.js';
import { dartCase, renderDart } from '../codegen/dart.js';
import { renderTypeScript } from '../codegen/typescript.js';
import { EventGraph } from '../graph.js';

function shop(): EventGraph {
  const g = new EventGraph();
  const node = (context: string, id: string, type: string, data?: Record<string, unknown>) =>
    g.addNode({ id, type, label: id, context, data });
  node('shop', 'place-order', 'command', { rejects: ['OUT_OF_STOCK', 'CART_EMPTY'] });
  node('shop', 'order-placed', 'event');
  node('shop', 'checkout', 'screen');
  node('shop', 'browse', 'command');
  node('billing', 'refund', 'command', { rejects: { ALREADY_REFUNDED: 'status == refunded' } });
  node('billing', 'browse', 'command');
  g.addEdge({ from: 'shop.place-order', to: 'shop.order-placed', type: 'produces' });
  g.addEdge({ from: 'shop.checkout', to: 'shop.place-order', type: 'offers' });
  return g;
}

const dirs: string[] = [];
afterAll(() => dirs.forEach(d => rmSync(d, { recursive: true, force: true })));

describe('contract model', () => {
  it('uses bare ids where unique and qualified ones where two contexts share an id', () => {
    const model = contractModel(shop());
    expect(model.commands.map(c => c.id)).toEqual(['billing.browse', 'place-order', 'refund', 'shop.browse']);
    expect(model.commands.find(c => c.id === 'place-order')).toEqual({ id: 'place-order', rejects: ['OUT_OF_STOCK', 'CART_EMPTY'], emits: ['order-placed'] });
    expect(model.commands.find(c => c.id === 'refund')!.rejects).toEqual(['ALREADY_REFUNDED']);
    expect(model.codes).toEqual(['ALREADY_REFUNDED', 'CART_EMPTY', 'OUT_OF_STOCK']);
    expect(model.surfaces).toEqual([{ id: 'checkout', kind: 'screen', offers: ['place-order'] }]);
  });
});

describe('TypeScript contract', () => {
  const tsc = join(createRequire(import.meta.url).resolve('typescript/package.json'), '..', 'bin', 'tsc');
  function compile(consumer: string) {
    const dir = mkdtempSync(join(tmpdir(), 'eventgraph-contract-ts-'));
    dirs.push(dir);
    writeFileSync(join(dir, 'contract.ts'), renderTypeScript(contractModel(shop())));
    writeFileSync(join(dir, 'screen.ts'), consumer);
    return spawnSync(process.execPath, [tsc, '--noEmit', '--strict', '--target', 'es2022', '--module', 'es2022', '--moduleResolution', 'bundler', join(dir, 'contract.ts'), join(dir, 'screen.ts')], { encoding: 'utf-8' });
  }

  it('compiles a screen that handles every code of what it offers', () => {
    const result = compile([
      "import type { Outcome, SurfaceRefusals } from './contract.js';",
      "export const messages: SurfaceRefusals<'checkout'> = { 'place-order': { OUT_OF_STOCK: 'Sold out', CART_EMPTY: 'Your cart is empty' } };",
      "export const ok: Outcome<'place-order'> = { ok: true, events: ['order-placed'] };",
      "export const no: Outcome<'place-order'> = { ok: false, code: 'CART_EMPTY' };",
    ].join('\n'));
    expect(result.stdout + result.stderr).toBe('');
    expect(result.status).toBe(0);
  });

  it('does not compile a screen that forgets a code, or a handler that invents one', () => {
    const result = compile([
      "import type { Outcome, SurfaceRefusals } from './contract.js';",
      "export const messages: SurfaceRefusals<'checkout'> = { 'place-order': { OUT_OF_STOCK: 'Sold out' } };",
      "export const no: Outcome<'place-order'> = { ok: false, code: 'PAYMENT_DECLINED' };",
      "export const wrong: Outcome<'place-order'> = { ok: true, events: ['refund-issued'] };",
    ].join('\n'));
    expect(result.status).not.toBe(0);
    expect(result.stdout).toContain('CART_EMPTY');
    expect(result.stdout).toContain('PAYMENT_DECLINED');
    expect(result.stdout).toContain('refund-issued');
  });
});

describe('Dart contract', () => {
  it('names cases the Dart way and keeps clear of keywords and Enum members', () => {
    expect(dartCase('place-order')).toBe('placeOrder');
    expect(dartCase('default')).toBe('default_');
    expect(dartCase('name')).toBe('name_');
  });

  it('renders enhanced enums and exhaustive lookup tables', () => {
    const dart = renderDart(contractModel(shop()));
    expect(dart).toContain("enum PlaceOrderRejection {\n  outOfStock('OUT_OF_STOCK'),\n  cartEmpty('CART_EMPTY'),\n  ;");
    expect(dart).toContain('        ModelCommand.placeOrder => [ModelRejection.outOfStock, ModelRejection.cartEmpty],');
  });

  const dart = spawnSync('dart', ['--version'], { encoding: 'utf-8' });
  it.skipIf(dart.status !== 0)('analyses clean, and an incomplete switch over a refusal enum does not', () => {
    const dir = mkdtempSync(join(tmpdir(), 'eventgraph-contract-dart-'));
    dirs.push(dir);
    writeFileSync(join(dir, 'contract.dart'), renderDart(contractModel(shop())));
    const check = (body: string) => {
      writeFileSync(join(dir, 'screen.dart'), "import 'contract.dart';\n\nString message(PlaceOrderRejection code) => switch (code) {\n" + body + '};\n');
      return spawnSync('dart', ['analyze', '--fatal-infos', dir], { encoding: 'utf-8' });
    };
    const complete = check("  PlaceOrderRejection.outOfStock => 'Sold out',\n  PlaceOrderRejection.cartEmpty => 'Empty',\n");
    expect(complete.status, complete.stdout).toBe(0);
    const missing = check("  PlaceOrderRejection.outOfStock => 'Sold out',\n");
    expect(missing.status).not.toBe(0);
    expect(missing.stdout).toContain('non_exhaustive_switch');
  });
});

describe('Swift contract', () => {
  it('names cases the Swift way', () => {
    expect(swiftCase('place-order')).toBe('placeOrder');
    expect(swiftCase('shop.browse')).toBe('shopBrowse');
    expect(swiftCase('OUT_OF_STOCK')).toBe('outOfStock');
    expect(swiftCase('default')).toBe(String.fromCharCode(96) + 'default' + String.fromCharCode(96));
  });

  it('renders one refusal enum per refusing command and the lookup tables', () => {
    const swift = renderSwift(contractModel(shop()));
    expect(swift).toContain('public enum PlaceOrderRejection: String, CaseIterable, Sendable {\n    case outOfStock = "OUT_OF_STOCK"\n    case cartEmpty = "CART_EMPTY"\n}');
    expect(swift).toContain('        case .placeOrder: [.outOfStock, .cartEmpty]');
    expect(swift).toContain('        case .placeOrder: [.orderPlaced]');
    expect(swift).not.toContain('ShopBrowseRejection');
  });

  const swiftc = spawnSync('xcrun', ['--find', 'swiftc'], { encoding: 'utf-8' });
  it.skipIf(swiftc.status !== 0)('type-checks, and an incomplete switch over a refusal enum does not', () => {
    const dir = mkdtempSync(join(tmpdir(), 'eventgraph-contract-swift-'));
    dirs.push(dir);
    writeFileSync(join(dir, 'Contract.swift'), renderSwift(contractModel(shop())));
    const check = (screen: string) => {
      writeFileSync(join(dir, 'Screen.swift'), screen);
      return spawnSync('xcrun', ['swiftc', '-typecheck', join(dir, 'Contract.swift'), join(dir, 'Screen.swift')], { encoding: 'utf-8' });
    };
    const complete = check('func message(_ code: PlaceOrderRejection) -> String {\n    switch code {\n    case .outOfStock: "Sold out"\n    case .cartEmpty: "Empty"\n    }\n}\n');
    expect(complete.stderr).toBe('');
    const missing = check('func message(_ code: PlaceOrderRejection) -> String {\n    switch code {\n    case .outOfStock: "Sold out"\n    }\n}\n');
    expect(missing.status).not.toBe(0);
    expect(missing.stderr).toContain('must be exhaustive');
  });
});
