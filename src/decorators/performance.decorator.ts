import { performance } from 'perf_hooks';

export function LogExecutionTime(): MethodDecorator {
  return function (
    target: object,
    propertyKey: string | symbol,
    descriptor: PropertyDescriptor,
  ) {
    const originalMethod = descriptor.value;

    descriptor.value = async function (...args: any[]) {
      const className = target.constructor.name;
      const start = performance.now();
      const result = await originalMethod.apply(this, args);
      const end = performance.now();

      console.log(
        `ExecutionTime - ${className}::${String(propertyKey)} executed in ${(end - start).toFixed(2)} ms`,
      );

      return result;
    };

    return descriptor;
  };
}
