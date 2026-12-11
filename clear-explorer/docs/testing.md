# Test environment

A small, key-free environment to try ClearExplorer against. It costs a few euros a month (Service Bus Standard
is needed for topics); delete the resource group when you are done.

Check that the CLI points at the subscription you mean before anything else:

```powershell
az account show --query "{name:name, user:user.name}" -o table
```

## Create

```powershell
$rg = "rg-clearexplorer-test-weu"
$suffix = "{0:x4}" -f (Get-Random -Maximum 65535)
$storage = "stclrexp$suffix"
$bus = "sb-clrexp-$suffix"
$func = "func-clrexp-$suffix"

az group create -n $rg -l westeurope --tags purpose=clearexplorer-test
az storage account create -n $storage -g $rg -l westeurope --sku Standard_LRS --kind StorageV2 `
  --allow-shared-key-access false --allow-blob-public-access false --min-tls-version TLS1_2
az servicebus namespace create -n $bus -g $rg -l westeurope --sku Standard --disable-local-auth true
az servicebus queue create -g $rg --namespace-name $bus -n orders --max-delivery-count 3
az servicebus queue create -g $rg --namespace-name $bus -n invoices
az servicebus topic create -g $rg --namespace-name $bus -n events
az servicebus topic subscription create -g $rg --namespace-name $bus --topic-name events -n billing --max-delivery-count 3
az servicebus topic subscription create -g $rg --namespace-name $bus --topic-name events -n audit
az functionapp create -g $rg -n $func --flexconsumption-location westeurope --runtime dotnet-isolated `
  --runtime-version 10.0 --storage-account $storage --deployment-storage-auth-type SystemAssignedIdentity --assign-identity "[system]"
```

Switch the Function App to identity-based connections (the CLI creates a connection string first):

```powershell
az functionapp config appsettings delete -g $rg -n $func --setting-names AzureWebJobsStorage
az functionapp config appsettings set -g $rg -n $func --settings `
  "AzureWebJobsStorage__accountName=$storage" "AzureWebJobsStorage__credential=managedidentity" `
  "ServiceBusConnection__fullyQualifiedNamespace=$bus.servicebus.windows.net"
```

Give yourself the data roles on the test resource group (in a shared environment, assign them to a group):

```powershell
$me = az ad signed-in-user show --query id -o tsv
$scope = az group show -n $rg --query id -o tsv
"Storage Table Data Contributor", "Storage Blob Data Contributor", "Storage Queue Data Contributor", "Azure Service Bus Data Owner" |
  ForEach-Object { az role assignment create --assignee-object-id $me --assignee-principal-type User --role $_ --scope $scope }
```

Contributor roles are only needed here because the seed script writes data; ClearExplorer itself needs the
reader roles in [rbac.md](rbac.md).

## Seed

```powershell
cd scripts/seed
dotnet run seed.cs -- $storage $bus
```

It creates the tables `Orders` (300 rows) and `IntegrationLog` (150 rows), the containers `exports` (JSON in
dated folders) and `archive` (text and binary), the storage queue `email-outbox`, and sends messages to
`orders`, `invoices` and `events`, dead-lettering some on `orders` and `events/subscriptions/billing` with
different reasons. Running it again adds more messages.

If the first run fails with 403, the role assignments have not reached the data plane yet: wait a few minutes.

## Load test data

A 300 000-row table and 400 small tables in the storage account (about 20 seconds), and a Cosmos DB for Table
account with its own big table:

```powershell
dotnet run bulk.cs -- "https://$storage.table.core.windows.net" 300000 400

$cosmos = "cosmos-clrexp-$suffix"
az cosmosdb create -n $cosmos -g $rg --capabilities EnableTable EnableServerless `
  --locations regionName=westeurope --disable-local-auth true
"Telemetry", "Devices", "Alerts" | ForEach-Object { az cosmosdb table create -a $cosmos -g $rg -n $_ }
```

Data-plane roles cannot create Cosmos DB tables, hence `az cosmosdb table create`. Give yourself the Cosmos DB
Built-in Data Contributor role (`...0002`) with the command in [rbac.md](rbac.md), then:

```powershell
dotnet run bulk.cs -- "https://$cosmos.table.cosmos.azure.com" 20000 0 4
```

Serverless Cosmos DB throttles bursts, so the last argument keeps it to four parallel batches.

## Remove

Delete the resource group as soon as the test is done:

```powershell
az group delete -n $rg --yes
```
