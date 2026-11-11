import { toCategoryDto, type CategoryDto } from './dto'
import { getPayloadClient } from './payload-client'

/**
 * Public read of active marketplace categories via the service layer.
 * Uses explicit DTO mapping so no internal fields leave the server boundary.
 */
export async function listActiveCategories(): Promise<CategoryDto[]> {
  const payload = await getPayloadClient()
  const result = await payload.find({
    collection: 'categories',
    where: { isActive: { equals: true } },
    sort: 'name',
    limit: 50,
    overrideAccess: true,
  })
  return result.docs.map(toCategoryDto)
}
