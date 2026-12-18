import { describe, expect, it } from 'vitest';
import { hostNameOf, isLoopbackHost, listenHost } from './listen-host';

describe('listenHost', () => {
  it('listens on loopback only in development', () => {
    expect(listenHost({ NODE_ENV: 'development' })).toEqual({
      host: '127.0.0.1',
      loopbackOnly: true,
    });
    expect(listenHost({})).toEqual({ host: '127.0.0.1', loopbackOnly: true });
  });

  it('listens on every interface in production', () => {
    expect(listenHost({ NODE_ENV: 'production' })).toEqual({
      host: '0.0.0.0',
      loopbackOnly: false,
    });
  });

  it('takes HOST when set, checking Host headers only while bound to loopback', () => {
    expect(listenHost({ NODE_ENV: 'development', HOST: '0.0.0.0' })).toEqual({
      host: '0.0.0.0',
      loopbackOnly: false,
    });
    expect(listenHost({ NODE_ENV: 'production', HOST: '127.0.0.1' })).toEqual({
      host: '127.0.0.1',
      loopbackOnly: true,
    });
    expect(listenHost({ HOST: 'localhost' }).loopbackOnly).toBe(true);
  });
});

describe('isLoopbackHost', () => {
  it('accepts loopback names with or without a port', () => {
    for (const host of [
      'localhost',
      'localhost:5000',
      '127.0.0.1:5000',
      '[::1]:5000',
      'app.localhost:5000',
    ]) {
      expect(isLoopbackHost(host)).toBe(true);
    }
  });

  it('refuses any other name, including a rebound domain', () => {
    for (const host of [
      'evil.example:5000',
      '192.168.1.20:5000',
      'localhost.evil.example',
      '',
      undefined,
    ]) {
      expect(isLoopbackHost(host)).toBe(false);
    }
  });

  it('reads the name out of an IPv6 Host header', () => {
    expect(hostNameOf('[::1]:5000')).toBe('[::1]');
  });
});
