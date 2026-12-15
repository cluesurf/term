; Term (.term and .tree) symbol tags for code navigation

; ---- Definitions ----

(deck_declaration
  name: (identifier) @name) @definition.module

(sandbox_declaration
  name: (identifier) @name) @definition.module

(form_declaration
  name: (identifier) @name) @definition.class

(face_declaration
  name: (identifier) @name) @definition.class

(look_declaration
  name: (identifier) @name) @definition.class

(band_declaration
  name: (identifier) @name) @definition.class

(mask_declaration
  name: (identifier) @name) @definition.interface

(task_declaration
  name: (identifier) @name) @definition.function

(view_declaration
  name: (identifier) @name) @definition.function

(rule_declaration
  name: (identifier) @name) @definition.function

(fact_declaration
  name: (identifier) @name) @definition.function

(mine_declaration
  name: (identifier) @name) @definition.function

(mint_declaration
  name: (identifier) @name) @definition.function

(hook_declaration
  name: (identifier) @name) @definition.function

(tree_declaration
  name: (identifier) @name) @definition.macro

(firm_statement
  name: (identifier) @name) @definition.constant

(host_statement
  name: (identifier) @name) @definition.constant

; ---- References ----

(call_expression
  function: (identifier) @name) @reference.call

(call_expression
  function: (member_expression
    property: (identifier) @name)) @reference.call

(fuse_statement
  name: (identifier) @name) @reference.call

(wear_declaration
  name: (identifier) @name) @reference.implementation

(suit_declaration
  name: (identifier) @name) @reference.implementation
