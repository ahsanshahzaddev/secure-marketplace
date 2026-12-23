import { isMinimumAge18 } from '@/lib/validation/verification'
import type { AiVerificationAuditRecord } from './ai-verification-engine'
import type { FaceComparisonResult } from './gemini-face-comparison'

export interface IdentityPreCheckInput {
  cnicNumber: string
  dateOfBirth: string
  fullName: string
  requiredDocumentsPresent: boolean
  imagesDecodable: boolean
  passkeyExists: boolean
}

export interface IdentityPreCheckResult {
  provider: 'simulated-nadra-precheck'
  label: 'Automated pre-check (simulated)'
  checkedAt: string
  cnicFormatValid: boolean
  dobValid: boolean
  ageEligible: boolean
  requiredDocumentsPresent: boolean
  imagesDecodable: boolean
  passkeyExists: boolean
  allChecksPassed: boolean
  notes: string[]
  faceComparison?: FaceComparisonResult
  aiVerification?: AiVerificationAuditRecord
}

export interface IdentityCheckProvider {
  runPreCheck(input: IdentityPreCheckInput): Promise<IdentityPreCheckResult>
}

/**
 * Simulated identity pre-check provider (Phase 3).
 * Performs format, age, document presence, image decodability, and passkey existence checks only.
 * Never connects to NADRA, never performs face matching, and never auto-approves applications.
 */
export class SimulatedIdentityCheckProvider implements IdentityCheckProvider {
  async runPreCheck(input: IdentityPreCheckInput): Promise<IdentityPreCheckResult> {
    const cnicFormatValid = /^\d{5}-\d{7}-\d$/.test(input.cnicNumber)
    const dobValid = /^\d{4}-\d{2}-\d{2}$/.test(input.dateOfBirth) && !Number.isNaN(Date.parse(input.dateOfBirth))
    const ageEligible = dobValid && isMinimumAge18(input.dateOfBirth)

    const notes: string[] = [
      'Automated pre-check (simulated): human admin review of CNIC images and selfie is required.',
    ]
    if (!cnicFormatValid) notes.push('CNIC does not match XXXXX-XXXXXXX-X format.')
    if (!dobValid) notes.push('Date of birth is not valid.')
    if (!ageEligible) notes.push('Applicant must be at least 18 years old.')
    if (!input.requiredDocumentsPresent) notes.push('Missing one or more required verification documents.')
    if (!input.imagesDecodable) notes.push('One or more uploaded images could not be decoded.')
    if (!input.passkeyExists) notes.push('No WebAuthn passkey credential registered.')

    const allChecksPassed =
      cnicFormatValid &&
      dobValid &&
      ageEligible &&
      input.requiredDocumentsPresent &&
      input.imagesDecodable &&
      input.passkeyExists

    return {
      provider: 'simulated-nadra-precheck',
      label: 'Automated pre-check (simulated)',
      checkedAt: new Date().toISOString(),
      cnicFormatValid,
      dobValid,
      ageEligible,
      requiredDocumentsPresent: input.requiredDocumentsPresent,
      imagesDecodable: input.imagesDecodable,
      passkeyExists: input.passkeyExists,
      allChecksPassed,
      notes,
    }
  }
}

export const identityCheckProvider: IdentityCheckProvider = new SimulatedIdentityCheckProvider()
