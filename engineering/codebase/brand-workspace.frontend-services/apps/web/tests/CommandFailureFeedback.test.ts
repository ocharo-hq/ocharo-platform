import { ref } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiFailureFactory } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { FileUploadPicker } from '@wod-sdk-beta/fe/presentation/forms';
import { feedbackBus } from '@/application/common/hooks/UseFeedback';
import type { AccessControls } from '@/application/common/hooks/UseAccess';
import type { WorkspaceControls } from '@/application/common/hooks/UseWorkspace';
import BrandsPage from '@/presentation/brands/pages/BrandsPage.vue';
import MediaPage from '@/presentation/media/pages/MediaPage.vue';

afterEach(() => vi.restoreAllMocks());
const failure = () => ResultExtensions.fail(ApiFailureFactory.create('http', new Response(null, { status: 500 })));
function controls() {
  const command = vi.fn().mockResolvedValue(failure());
  return {
    command,
    access: {
      busy: ref(false),
      session: ref(null),
      setDirty: vi.fn(),
      navigate: vi.fn(),
      authenticated: vi.fn(),
    } as unknown as AccessControls,
    workspace: {
      organizations: ref([]),
      brands: ref([]),
      media: ref([]),
      canEdit: ref(true),
      canApprove: ref(true),
      createBrand: command,
      uploadMedia: command,
    } as unknown as WorkspaceControls,
  };
}

describe('operator command failures', () => {
  it.each([BrandsPage])('toasts one safe request failure and preserves editable fields in %s', async (component) => {
    const notices = vi.spyOn(feedbackBus, 'notify');
    const { access, workspace, command } = controls();
    const wrapper = mount(component, { props: { access, workspace }, global: { stubs: { BuildIdentity: true } } });
    const inputs = wrapper.findAll('input');
    for (const input of inputs)
      await input.setValue(input.attributes('type') === 'email' ? 'owner@example.test' : 'example');
    await wrapper.get('form').trigger('submit');
    await flushPromises();
    expect(command).toHaveBeenCalledTimes(1);
    expect(notices).toHaveBeenCalledTimes(1);
    expect(notices).toHaveBeenCalledWith(
      expect.objectContaining({ tone: 'danger', description: expect.stringContaining('could not complete') }),
    );
    expect(wrapper.find('[role=alert]').exists()).toBe(false);
    expect(wrapper.find('form').exists()).toBe(true);
    wrapper.unmount();
  });

  it('keeps selected image validation inline while an upload request failure uses a toast', async () => {
    const notices = vi.spyOn(feedbackBus, 'notify');
    const { access, workspace, command } = controls();
    const wrapper = mount(MediaPage, { props: { access, workspace } });
    wrapper.findComponent(FileUploadPicker).vm.$emit('files-change', [], [new File(['bad'], 'bad.txt')]);
    await flushPromises();
    expect(wrapper.get('[role=alert]').text()).toContain('Use one PNG or JPEG');
    expect(notices).not.toHaveBeenCalled();
    wrapper
      .findComponent(FileUploadPicker)
      .vm.$emit('files-change', [new File(['image'], 'photo.png', { type: 'image/png' })], []);
    await wrapper.get('textarea').setValue('Photograph by Ocharo');
    await wrapper.get('form').trigger('submit');
    await flushPromises();
    expect(command).toHaveBeenCalledTimes(1);
    expect(notices).toHaveBeenCalledTimes(1);
    expect(wrapper.text()).toContain('photo.png');
    expect(wrapper.find('[role=alert]').exists()).toBe(false);
    wrapper.unmount();
  });

  it('toasts the reason the server refused an upload, and toasts it again when the retry fails alike', async () => {
    const notices = vi.spyOn(feedbackBus, 'notify');
    const { access, workspace, command } = controls();
    command.mockResolvedValue(
      ResultExtensions.fail(
        ApiFailureFactory.create('http', new Response(null, { status: 400 }), {
          detail: 'Animated images are not supported.',
        }),
      ),
    );
    const wrapper = mount(MediaPage, { props: { access, workspace } });
    wrapper
      .findComponent(FileUploadPicker)
      .vm.$emit('files-change', [new File(['image'], 'photo.png', { type: 'image/png' })], []);
    await wrapper.get('textarea').setValue('Photograph by Ocharo');
    for (const attempt of [1, 2]) {
      await wrapper.get('form').trigger('submit');
      await flushPromises();
      expect(notices).toHaveBeenCalledTimes(attempt);
      expect(notices).toHaveBeenLastCalledWith(
        expect.objectContaining({ description: 'Animated images are not supported.' }),
      );
    }
    wrapper.unmount();
  });
});
