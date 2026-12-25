import { AsyncLocalStorage } from 'node:async_hooks';

/** `membership_id` của người gửi request hiện tại, để database ghi nhật ký. Job nền thì không có. */
export const actor = new AsyncLocalStorage<string>();
