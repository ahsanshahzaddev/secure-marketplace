import { Categories } from './Categories'
import { Conversations } from './Conversations'
import { ListingRevisions } from './ListingRevisions'
import { Listings } from './Listings'
import { Messages } from './Messages'
import { OneTimeTokens } from './OneTimeTokens'
import { Reports } from './Reports'
import { Sessions } from './Sessions'
import { StoredFiles } from './StoredFiles'
import { Users } from './Users'
import { VerificationApplications } from './VerificationApplications'
import { WebAuthnCredentials } from './WebAuthnCredentials'

export const collections = [
  Users,
  Sessions,
  OneTimeTokens,
  WebAuthnCredentials,
  StoredFiles,
  VerificationApplications,
  Categories,
  Listings,
  ListingRevisions,
  Conversations,
  Messages,
  Reports,
]
