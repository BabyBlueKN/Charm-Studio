/** Worked with a finger: the phone. */
export const onPhone = (): boolean => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
/** The device that is held, as it is called in what is said of where something is. */
export const thisDevice = (): string => (onPhone() ? 'this phone' : 'this computer');
