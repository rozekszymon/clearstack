# Roles ClearExplorer needs

ClearExplorer never uses keys. Everything it does is an Entra ID call that Azure checks against your role
assignments. Give each person the smallest role on the smallest scope that covers what they need, and prefer
assigning roles to a group rather than to single users.

## Read-only use

| Feature | Role | Scope | Why |
| --- | --- | --- | --- |
| Subscription and resource lists, Service Bus tree and counts | [Reader](https://learn.microsoft.com/azure/role-based-access-control/built-in-roles/general#reader) | subscription or resource group | Resource Manager list calls; message counts come from the entity resources, so no Service Bus data role is needed to see them |
| Tables | [Storage Table Data Reader](https://learn.microsoft.com/azure/role-based-access-control/built-in-roles/storage#storage-table-data-reader) | storage account (or one table) | query entities |
| Blobs | [Storage Blob Data Reader](https://learn.microsoft.com/azure/role-based-access-control/built-in-roles/storage#storage-blob-data-reader) | storage account (or one container) | list, preview, download |
| Storage queues | [Storage Queue Data Reader](https://learn.microsoft.com/azure/role-based-access-control/built-in-roles/storage#storage-queue-data-reader) | storage account (or one queue) | queue properties and peek |
| Service Bus peek | [Azure Service Bus Data Receiver](https://learn.microsoft.com/azure/role-based-access-control/built-in-roles/integration#azure-service-bus-data-receiver) | namespace, queue or topic | peek is a receive-side operation, even though nothing is removed |
| Cosmos DB for Table | [Cosmos DB Built-in Data Reader](https://learn.microsoft.com/azure/cosmos-db/table/how-to-connect-role-based-access-control) (`00000000-0000-0000-0000-000000000001`), a Cosmos DB data-plane role, not an Azure RBAC role | the Cosmos DB account | list tables and query entities; Reader on the account lists it in the sidebar |
| App settings | [Website Contributor](https://learn.microsoft.com/azure/role-based-access-control/built-in-roles/web-and-mobile#website-contributor) or a custom role with `Microsoft.Web/sites/config/list/action` | the App Service or Function App | listing settings is an action, because values can be secrets: Reader is not enough |

A custom role for reading app settings without the rest of Website Contributor:

```json
{
  "Name": "App Settings Reader",
  "Description": "Read App Service and Function App settings, nothing else.",
  "Actions": [
    "Microsoft.Web/sites/read",
    "Microsoft.Web/sites/config/list/action"
  ],
  "AssignableScopes": ["/subscriptions/<subscription-id>"]
}
```

## Writes

| Action | Role | Notes |
| --- | --- | --- |
| Purge active or dead-letter messages | Azure Service Bus Data Receiver | purge is a receive-and-delete loop |
| Resubmit dead letters | Azure Service Bus Data Receiver + [Azure Service Bus Data Sender](https://learn.microsoft.com/azure/role-based-access-control/built-in-roles/integration#azure-service-bus-data-sender) | receives from the dead-letter queue, sends to the queue or topic |
| Reveal a masked app setting | the same role as reading settings | the value is fetched only on click |

[Azure Service Bus Data Owner](https://learn.microsoft.com/azure/role-based-access-control/built-in-roles/integration#azure-service-bus-data-owner)
covers both Service Bus rows, but it also allows managing entities, which ClearExplorer does not need.

Cosmos DB data-plane roles are assigned with the CLI or Bicep, not in the portal's Access control blade, and
they need a recent API version:

```powershell
$account = az cosmosdb show -g <resource-group> -n <account> --query id -o tsv
$me = az ad signed-in-user show --query id -o tsv
$body = @{ properties = @{
  roleDefinitionId = "$account/tableRoleDefinitions/00000000-0000-0000-0000-000000000001"
  scope = $account; principalId = $me } } | ConvertTo-Json -Compress
az rest --method PUT --body $body `
  --url "https://management.azure.com$account/tableRoleAssignments/$(New-Guid)?api-version=2024-12-01-preview"
```

## Checking what you have

ClearExplorer does this for you: **My access** on any resource (and every "No access" screen) lists the roles
that apply to you there and which features they allow. It needs `Microsoft.Authorization/roleAssignments/read`
on the resource, which Reader includes. By hand:

```powershell
az role assignment list --assignee <your-object-id> --all --query "[].{role:roleDefinitionName, scope:scope}" -o table
```

When a call is denied, ClearExplorer shows the error code Azure returned (for example
`AuthorizationPermissionMismatch`); match it to the table above. New role assignments can take a few minutes
to reach the data plane.

## Turning keys off

ClearExplorer works with shared keys and local authentication switched off, which is what we recommend:

- Storage: [prevent Shared Key authorization](https://learn.microsoft.com/azure/storage/common/shared-key-authorization-prevent)
  (`allowSharedKeyAccess: false`).
- Cosmos DB: [disable key-based authentication](https://learn.microsoft.com/azure/cosmos-db/table/security/how-to-disable-key-based-authentication)
  (`disableLocalAuth: true`).
- Service Bus: [disable local authentication](https://learn.microsoft.com/azure/service-bus-messaging/disable-local-authentication)
  (`disableLocalAuth: true`).
- Function Apps: use [identity-based connections](https://learn.microsoft.com/azure/azure-functions/functions-reference#configure-an-identity-based-connection)
  (`AzureWebJobsStorage__accountName`, `<Connection>__fullyQualifiedNamespace`); ClearExplorer labels these settings
  "RBAC identity" so leftovers with keys stand out.
