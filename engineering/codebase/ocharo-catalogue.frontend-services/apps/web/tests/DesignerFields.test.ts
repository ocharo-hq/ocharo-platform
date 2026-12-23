import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import { ElementBounds } from '../src/domain/design/DesignBounds';
import BoundedNumberField from '../src/presentation/design/BoundedNumberField.vue';
import RequiredTextField from '../src/presentation/design/RequiredTextField.vue';
import { typeText } from './helpers/DesignerScreen';

describe('bounded number field (CF-05)', () => {
  function open(modelValue = 40) {
    const field = mount(BoundedNumberField, { props: { label: 'Width', modelValue, bounds: ElementBounds.width } });
    const input = field.get<HTMLInputElement>('input');
    const commit = async (value: string) => {
      await typeText(input, value);
      await input.trigger('change');
      await field.vm.$nextTick();
    };
    return { field, input, commit };
  }

  it.each(['', '0', '-3', '2001'])('refuses “%s”, shows the last value again and says the range', async (value) => {
    const { field, input, commit } = open();
    await commit(value);
    expect([field.emitted('update:modelValue'), input.element.value]).toEqual([undefined, '40']);
    expect(field.text()).toContain('Use a number from 0.1 to 2000. The last value was kept.');
    await commit('12.5');
    expect([field.emitted('update:modelValue'), field.text()]).toEqual([[[12.5]], 'Width']);
  });

  it('shows two decimals and never rounds the value it was given', async () => {
    const { field, input, commit } = open(209.888667);
    expect(input.element.value).toBe('209.89');
    await commit('209.89');
    expect(field.emitted('update:modelValue')).toBeUndefined();
  });

  it('shows the held value again when the draft refuses an accepted number', async () => {
    const { input, commit } = open();
    // The parent keeps 40, as a designer does while an action runs.
    await commit('50');
    expect(input.element.value).toBe('40');
  });
});

describe('required text field (CF-05)', () => {
  function open(isLive = false) {
    const field = mount(RequiredTextField, {
      props: {
        label: 'Page title',
        modelValue: 'Cover',
        maxlength: 160,
        isLive,
        'onUpdate:modelValue': (value: string): void => {
          void field.setProps({ modelValue: value });
        },
      },
    });
    return { field, input: field.get<HTMLInputElement>('input') };
  }

  it('emits the finished text once, and nothing for an empty one', async () => {
    const { field, input } = open();
    await typeText(input, 'Open');
    await typeText(input, 'Opening');
    await input.trigger('change');
    expect(field.emitted('update:modelValue')).toEqual([['Opening']]);
    await typeText(input, '   ');
    await input.trigger('change');
    await field.vm.$nextTick();
    expect([field.emitted('update:modelValue'), input.element.value]).toEqual([[['Opening']], 'Opening']);
    expect(field.text()).toContain('This field cannot be empty. Its last value was kept.');
  });

  it('emits each key when live, and returns to where the edit began when it is emptied', async () => {
    const { field, input } = open(true);
    await input.trigger('focus');
    for (const value of ['Co', 'C', '']) await typeText(input, value);
    await input.trigger('change');
    await field.vm.$nextTick();
    expect([field.emitted('update:modelValue'), input.element.value]).toEqual([[['Co'], ['C'], ['Cover']], 'Cover']);
  });
});
