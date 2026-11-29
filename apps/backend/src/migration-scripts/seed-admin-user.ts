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

  if (existingUsers.length > 0) {
    return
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

  const { result: createdUsers } = await createUsersWorkflow(container).run({
    input: {
      users: [{ email }],
    },
  })

  const createdUser = createdUsers[0]

  await authModuleService.updateAuthIdentities({
    id: authIdentityId,
    app_metadata: {
      user_id: createdUser.id,
    },
  })

  logger.info(`Created and linked admin user ${email} (${createdUser.id})`)
}
