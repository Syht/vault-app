import type { IpcError } from '../native/generated/contracts';

type IpcErrorCode = IpcError['code'];

const ipcErrorCodes = {
  internal: true,
  invalid_request: true,
  busy: true,
  csv_preview_busy: true,
  unavailable: true,
  incompatible: true,
  corrupt: true,
  invalid_name: true,
  invalid_profile_id: true,
  missing_profile: true,
  last_profile: true,
  confirmation_required: true,
  stale_context: true,
  invalid_field: true,
  missing_media: true,
  missing_library_entry: true,
  review_required: true,
  review_expired: true,
  immutable_type: true,
  media_referenced: true,
  cover_changed: true,
  cover_token_unavailable: true,
  cover_read_failed: true,
  cover_input_too_large: true,
  cover_unsupported_format: true,
  cover_invalid_image: true,
  cover_invalid_dimensions: true,
  cover_output_too_large: true,
  external_network: true,
  external_unconfigured: true,
  external_not_found: true,
  external_invalid_edition: true,
  external_rights_unavailable: true,
  external_reference_conflict: true,
  external_preview_unavailable: true,
  external_preview_in_use: true,
  external_unsupported_type: true,
  external_link_unavailable: true,
} satisfies Record<IpcErrorCode, true>;

export function ipcErrorCode(error: unknown): IpcErrorCode | null {
  if (typeof error !== 'object' || error === null) return null;
  const code: unknown = Object.getOwnPropertyDescriptor(error, 'code')?.value;
  if (typeof code !== 'string' || !Object.hasOwn(ipcErrorCodes, code)) return null;
  return code as IpcErrorCode;
}
