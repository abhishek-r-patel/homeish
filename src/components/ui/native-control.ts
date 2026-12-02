// Update native controls without React's value tracker swallowing the event.
export function setNativeValue(
  control: HTMLInputElement | HTMLSelectElement,
  value: string,
) {
  const setter = Object.getOwnPropertyDescriptor(
    Object.getPrototypeOf(control),
    'value',
  )?.set;
  if (setter) {
    setter.call(control, value);
  } else {
    control.value = value;
  }
}
