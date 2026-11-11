export interface IdentityPreCheckInput {
  cnicNumber: string
  dateOfBirth: string
  fullName: string
}

export interface IdentityPreCheckResult {
  provider: 'simulated-nadra-precheck'
  checkedAt: string
  cnicFormatValid: boolean
  ageEligible: boolean
  notes: string[]
}

export interface IdentityCheckProvider {
  runPreCheck(input: IdentityPreCheckInput): Promise<IdentityPreCheckResult>
}

/**
 * Simulated pre-check provider (Phase 3).
 * Performs format and minimum-age checks only; does not connect to NADRA or run biometric face matching.
 */
export class SimulatedIdentityCheckProvider implements IdentityCheckProvider {
  async runPreCheck(input: IdentityPreCheckInput): Promise<IdentityPreCheckResult> {
    const cnicFormatValid = /^\d{5}-\d{7}-\d$/.test(input.cnicNumber)
    const dob = new Date(input.dateOfBirth)
    const now = new Date()
    let age = now.getUTCFullYear() - dob.getUTCFullYear()
    const monthDiff = now.getUTCMonth() - dob.getUTCMonth()
    if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < dob.getUTCDate())) {
      age -= 1
    }
    const ageEligible = !Number.isNaN(dob.getTime()) && age >= 18

    const notes: string[] = [
      'Simulated pre-check only; human admin review of CNIC images and selfie is required.',
    ]
    if (!cnicFormatValid) notes.push('CNIC does not match XXXXX-XXXXXXX-X format.')
    if (!ageEligible) notes.push('Applicant must be at least 18 years old.')

    return {
      provider: 'simulated-nadra-precheck',
      checkedAt: now.toISOString(),
      cnicFormatValid,
      ageEligible,
      notes,
    }
  }
}

export const identityCheckProvider: IdentityCheckProvider = new SimulatedIdentityCheckProvider()
