; Term (.tree) scopes, definitions, and references

; ---- Scopes ----

[
  (source_file)
  (form_declaration)
  (task_declaration)
  (view_declaration)
  (look_declaration)
  (face_declaration)
  (rule_declaration)
  (test_declaration)
  (hook_declaration)
  (dock_declaration)
  (mask_declaration)
  (wear_declaration)
  (tree_declaration)
  (mine_declaration)
  (mint_declaration)
  (case_clause)
  (fork_statement)
  (walk_statement)
  (sift_statement)
  (block)
] @local.scope

; ---- Definitions ----

(form_declaration
  name: (identifier) @local.definition.type)

(mask_declaration
  name: (identifier) @local.definition.type)

(face_declaration
  name: (identifier) @local.definition.type)

(task_declaration
  name: (identifier) @local.definition.function)

(view_declaration
  name: (identifier) @local.definition.function)

(tree_declaration
  name: (identifier) @local.definition.macro)

(rule_declaration
  name: (identifier) @local.definition.function)

(mine_declaration
  name: (identifier) @local.definition.function)

(mint_declaration
  name: (identifier) @local.definition.function)

(take_clause
  name: (identifier) @local.definition.parameter)

(save_statement
  target: (identifier) @local.definition.var)

(host_statement
  name: (identifier) @local.definition.constant)

(link_clause
  name: (identifier) @local.definition.field)

(find_statement
  name: (identifier) @local.definition.import)

; ---- References ----

(identifier) @local.reference
