import Lake
open Lake DSL

package «micro-kernel» where
  leanOptions := #[
    ⟨`linter.unusedVariables, true⟩,
    ⟨`weak.linter.unusedTactic, true⟩
  ]

@[default_target]
lean_lib «MicroKernel» where
