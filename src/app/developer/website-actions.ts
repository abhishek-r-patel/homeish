// Validate and authorize developer-console mutations at the server boundary.
'use server';

import { requireDeveloperContext } from '@/core/developer/operation-context';
import {
  saveDeveloperPlatformUpdate,
  withdrawDeveloperPlatformUpdate,
} from '@/core/updates/operations';
import {
  deleteDeveloperWebsiteEnquiry,
  handleDeveloperWebsiteEnquiry,
  saveDeveloperWebsiteSettings,
} from '@/core/website/enquiries';
import { revalidatePath } from 'next/cache';

import {
  enquiryIdSchema,
  parseForm,
  runDeveloperAction,
  websiteSettingsSchema,
} from './action-context';

export async function saveDeveloperWebsiteSettingsAction(formData: FormData) {
  return runDeveloperAction('developer.website.settings.save', async () => {
    await saveDeveloperWebsiteSettings(
      parseForm(websiteSettingsSchema, formData),
    );
    revalidatePath('/');
    revalidatePath('/privacy');
    revalidatePath('/developer');
    return { ok: true, message: 'Website settings saved.' };
  });
}

export async function handleWebsiteEnquiryAction(formData: FormData) {
  return runDeveloperAction('developer.website.enquiry.handle', async () => {
    const { enquiryId } = parseForm(enquiryIdSchema, formData);
    await handleDeveloperWebsiteEnquiry(enquiryId);
    revalidatePath('/developer');
    return { ok: true, message: 'Enquiry marked as handled.' };
  });
}

export async function deleteWebsiteEnquiryAction(formData: FormData) {
  return runDeveloperAction('developer.website.enquiry.delete', async () => {
    const { enquiryId } = parseForm(enquiryIdSchema, formData);
    await deleteDeveloperWebsiteEnquiry(enquiryId);
    revalidatePath('/developer');
    return { ok: true, message: 'Enquiry deleted.' };
  });
}

export async function savePlatformUpdateAction(formData: FormData) {
  return runDeveloperAction(
    'developer.platformUpdate.save',
    async (requestId) => {
      const context = await requireDeveloperContext(requestId);
      await saveDeveloperPlatformUpdate(context, {
        updateId: String(formData.get('updateId') ?? '') || null,
        title: String(formData.get('title') ?? ''),
        body: String(formData.get('body') ?? ''),
        href: String(formData.get('href') ?? '').trim() || null,
        publish: formData.get('publish') === 'true',
        expectedUpdatedAt:
          String(formData.get('expectedUpdatedAt') ?? '') || null,
      });
      revalidatePath('/developer/whats-new');
      revalidatePath('/admin/whats-new');
      return { ok: true, message: 'Release note saved.' };
    },
  );
}

export async function withdrawPlatformUpdateAction(formData: FormData) {
  return runDeveloperAction(
    'developer.platformUpdate.withdraw',
    async (requestId) => {
      const context = await requireDeveloperContext(requestId);
      await withdrawDeveloperPlatformUpdate(
        context,
        String(formData.get('updateId') ?? ''),
        String(formData.get('expectedUpdatedAt') ?? ''),
      );
      revalidatePath('/developer/whats-new');
      revalidatePath('/admin/whats-new');
      return { ok: true, message: 'Release note withdrawn.' };
    },
  );
}
