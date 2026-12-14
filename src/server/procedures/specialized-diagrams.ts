export const SPECIALIZED_DIAGRAMS_PROCEDURE = `
When the input includes a Codebase map, also include diagrams for infrastructure and data-flow Blocks using
the same diagram and change shapes. Choose one concrete Reviewer question per slide.
For an infrastructure Block, show a deployment view of inputs, Terraform resources and their consumers. Use
depends-on or deploys relations. Ask which input, resource setting or deployment order changes a consumer's
behaviour. Cite the relevant module or resource lines and any checked evidence for what consumes it.
For a data-flow Block, show sources, processing steps and destinations. Use flows-to, reads or writes relations
that follow the direction of data movement. Ask what happens to an existing record, how two versions coexist,
or what a rollback leaves behind. Cite the query, schema, constraint or transformation involved in the change.
Keep the infrastructure and data slides focused at the relevant map level. Keep distinct questions and claims
in their own Blocks in a mixed PR.`;
