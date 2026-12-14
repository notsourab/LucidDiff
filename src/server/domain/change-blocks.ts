import type { Revision } from "../../shared/explanation.js";

export const TERRAFORM_FILE = /\.(?:tf|tfvars)(?:\.json)?$/i;
export const DATA_FILE = /\.(?:sql|cypher|cql|prisma)$/i;

/** Fresh Builds account for recognizable specialist files with dedicated, grounded Blocks. */
export function checkChangeBlocks(revision: Revision, changedFiles: string[], description: string): void {
  const terraform = revision.blocks.filter(({ kind }) => kind === "infrastructure");
  const changedTerraform = new Set(changedFiles.filter((file) => TERRAFORM_FILE.test(file)));
  if (changedTerraform.size &&
    !terraform.some(({ claims }) => claims.some(({ references }) => references.some(({ file }) => changedTerraform.has(file))))) {
    throw new Error("Terraform changed, but the Revision has no infrastructure Block citing changed Terraform files.");
  }
  for (const { terraformPlan } of terraform) {
    if (!terraformPlan) throw new Error("The infrastructure Block must say whether Terraform plan output was attached.");
    if (terraformPlan.status === "attached" && !description.includes(terraformPlan.url)) {
      throw new Error("The infrastructure Block cites Terraform plan output that is not linked from the PR.");
    }
  }
  const changedData = new Set(changedFiles.filter((file) => DATA_FILE.test(file)));
  if (changedData.size && !revision.blocks.some(({ kind, claims }) => kind === "data-flow"
    && claims.some(({ references }) => references.some(({ file }) => changedData.has(file))))) {
    throw new Error("Database code changed, but the Revision has no data-flow Block citing the changed database files.");
  }
}
