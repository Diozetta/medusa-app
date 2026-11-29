import { MedusaContainer } from "@medusajs/framework"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { createUsersWorkflow } from "@medusajs/medusa/core-flows"

export default async function seedAdminUser({
  container,
}: {
  container: MedusaContainer
}) {
  const email = process.env.ADMIN_EMAIL
  const password = process.env.ADMIN_PASSWORD

  if (!email || !password) {
    return
  }

  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const authModuleService = container.resolve(Modules.AUTH)

  const { data: existingUsers } = await query.graph({
    entity: "user",
    fields: ["id", "email"],
    filters: { email },
  })

  let user = existingUsers[0]

  if (!user) {
    const { result: createdUsers } = await createUsersWorkflow(container).run({
      input: {
        users: [{ email }],
      },
    })
    user = createdUsers[0]
    logger.info(`Created admin user ${email} (${user.id})`)
  }

  const { data: providerIdentities } = await query.graph({
    entity: "provider_identity",
    fields: ["id", "entity_id", "provider", "auth_identity_id"],
    filters: { entity_id: email, provider: "emailpass" },
  })

  let authIdentityId = providerIdentities[0]?.auth_identity_id

  if (!authIdentityId) {
    const { authIdentity, error } = await authModuleService.register(
      "emailpass",
      {
        body: { email, password },
      }
    )

    if (error || !authIdentity) {
      logger.error(`Failed to register auth identity for ${email}: ${error}`)
      return
    }

    authIdentityId = authIdentity.id
  }

  const { data: authIdentities } = await query.graph({
    entity: "auth_identity",
    fields: ["id", "app_metadata"],
    filters: { id: authIdentityId },
  })

  const currentUserId = authIdentities[0]?.app_metadata?.user_id

  if (currentUserId !== user.id) {
    await authModuleService.updateAuthIdentities({
      id: authIdentityId,
      app_metadata: {
        ...(authIdentities[0]?.app_metadata ?? {}),
        user_id: user.id,
      },
    })
    logger.info(`Linked auth identity ${authIdentityId} to user ${user.id}`)
  }
}
