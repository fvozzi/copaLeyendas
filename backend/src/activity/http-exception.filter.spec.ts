import { HttpStatus, Logger, ServiceUnavailableException } from '@nestjs/common';
import type { ArgumentsHost } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HttpExceptionLogFilter } from './http-exception.filter';

describe('HttpExceptionLogFilter', () => {
  afterEach(() => vi.restoreAllMocks());

  it('preserves intentional public messages from 5xx HttpExceptions', () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const { host, response } = setup();
    new HttpExceptionLogFilter().catch(new ServiceUnavailableException('Servicio temporalmente no configurado.'), host);
    expect(response.status).toHaveBeenCalledWith(HttpStatus.SERVICE_UNAVAILABLE);
    expect(response.json).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 503, message: 'Servicio temporalmente no configurado.' }));
  });

  it('does not expose unexpected exception messages', () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const { host, response } = setup();
    new HttpExceptionLogFilter().catch(new Error('database-secret'), host);
    expect(response.json).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 500, message: 'Internal server error', requestId: 'request-id' }));
    expect(response.json).not.toHaveBeenCalledWith(expect.objectContaining({ message: 'database-secret' }));
  });
});

function setup() {
  const response = { status: vi.fn().mockReturnThis(), json: vi.fn() };
  const request = { activityRequestId: 'request-id', method: 'POST', originalUrl: '/api/test' };
  const host = { switchToHttp: () => ({ getRequest: () => request, getResponse: () => response }) } as unknown as ArgumentsHost;
  return { host, response };
}
