describe('Reprocessing import cycle', () => {
  it('loads when the RabbitMQ server module is imported first', () => {
    expect(() =>
      jest.isolateModules(() => {
        // eslint-disable-next-line global-require, @typescript-eslint/no-require-imports
        require('@/infra/mq/utils/rabbitmq-server/rabbitmq-server');
      })
    ).not.toThrow();
  });
});
