import { describe, expect, it, vi } from 'vitest';
import {
  SKIP_WAITING_MESSAGE,
  createServiceWorkerUpdater,
  isSkipWaitingMessage,
  type UpdaterContainer,
  type UpdaterRegistration,
  type UpdaterWorker,
} from './updater.ts';

class FakeWorker implements UpdaterWorker {
  state = 'installing';
  posted: unknown[] = [];
  private listeners: (() => void)[] = [];
  postMessage(message: unknown) {
    this.posted.push(message);
  }
  addEventListener(_type: 'statechange', listener: () => void) {
    this.listeners.push(listener);
  }
  setState(state: string) {
    this.state = state;
    for (const l of this.listeners) l();
  }
}

class FakeRegistration implements UpdaterRegistration {
  waiting: FakeWorker | null = null;
  installing: FakeWorker | null = null;
  updates = 0;
  private listeners: (() => void)[] = [];
  addEventListener(_type: 'updatefound', listener: () => void) {
    this.listeners.push(listener);
  }
  update() {
    this.updates++;
    return Promise.resolve();
  }
  /** Simula o navegador achando um `sw.js` novo e terminando de instalar. */
  installUpdate(): FakeWorker {
    const worker = new FakeWorker();
    this.installing = worker;
    for (const l of this.listeners) l();
    this.installing = null;
    this.waiting = worker;
    worker.setState('installed');
    return worker;
  }
}

function setup(registration = new FakeRegistration()) {
  let onControllerChange = () => {};
  const container: UpdaterContainer = {
    ready: Promise.resolve(registration),
    addEventListener: (_type, listener) => {
      onControllerChange = listener;
    },
  };
  const reload = vi.fn();
  const updater = createServiceWorkerUpdater(container, reload);
  return { registration, updater, reload, controllerChange: () => onControllerChange() };
}

describe('createServiceWorkerUpdater', () => {
  it('versão nova já esperando ao abrir a página: pede para assumir e recarrega uma vez', async () => {
    const registration = new FakeRegistration();
    const waiting = new FakeWorker();
    registration.waiting = waiting;
    const { updater, reload, controllerChange } = setup(registration);
    await updater.start();
    expect(waiting.posted).toEqual([SKIP_WAITING_MESSAGE]);
    controllerChange();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('versão nova instalada com a página aberta: pede para assumir', async () => {
    const { registration, updater } = setup();
    await updater.start();
    const worker = registration.installUpdate();
    expect(worker.posted).toEqual([SKIP_WAITING_MESSAGE]);
  });

  it('instalação já em andamento quando a página começa a escutar: pede para assumir ao terminar', async () => {
    const registration = new FakeRegistration();
    const worker = new FakeWorker();
    registration.installing = worker;
    const { updater } = setup(registration);
    await updater.start();
    expect(worker.posted).toEqual([]);
    registration.installing = null;
    registration.waiting = worker;
    worker.setState('installed');
    expect(worker.posted).toEqual([SKIP_WAITING_MESSAGE]);
  });

  it('check() procura versão nova no servidor', async () => {
    const { registration, updater } = setup();
    updater.check();
    expect(registration.updates).toBe(0);
    await updater.start();
    updater.check();
    expect(registration.updates).toBe(1);
  });

  it('check() não deixa escapar falha de rede', async () => {
    const registration = new FakeRegistration();
    registration.update = () => Promise.reject(new Error('offline'));
    const { updater } = setup(registration);
    await updater.start();
    expect(() => updater.check()).not.toThrow();
    await Promise.resolve();
  });

  it('com resenha em memória ou leitura em andamento: espera ficar livre', async () => {
    const { registration, updater, reload, controllerChange } = setup();
    updater.setBusy(true);
    await updater.start();
    const worker = registration.installUpdate();
    expect(worker.posted).toEqual([]);
    updater.setBusy(false);
    expect(worker.posted).toEqual([SKIP_WAITING_MESSAGE]);
    controllerChange();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('pede uma vez só, mesmo com várias mudanças de estado', async () => {
    const { registration, updater } = setup();
    await updater.start();
    const worker = registration.installUpdate();
    updater.setBusy(true);
    updater.setBusy(false);
    expect(worker.posted).toHaveLength(1);
  });

  it('troca de service worker que esta aba não pediu não recarrega', async () => {
    const { updater, reload, controllerChange } = setup();
    await updater.start();
    controllerChange();
    expect(reload).not.toHaveBeenCalled();
  });

  it('sem versão nova: não manda nada', async () => {
    const { updater, reload } = setup();
    await updater.start();
    updater.setBusy(false);
    expect(reload).not.toHaveBeenCalled();
  });
});

describe('isSkipWaitingMessage', () => {
  it.each([
    [SKIP_WAITING_MESSAGE, true],
    [{ type: 'SKIP_WAITING' }, true],
    [{ type: 'outra' }, false],
    ['SKIP_WAITING', false],
    [null, false],
    [undefined, false],
  ])('%j → %s', (data, expected) => {
    expect(isSkipWaitingMessage(data)).toBe(expected);
  });
});
