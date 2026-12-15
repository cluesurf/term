export interface Addition<Self = unknown> {
  add(self: Self, input1: Self): Self
}

export interface Subtraction<Self = unknown> {
  subtract(self: Self, input1: Self): Self
}

export interface Multiplication<Self = unknown> {
  multiply(self: Self, input1: Self): Self
}

export interface Division<Self = unknown> {
  divide(self: Self, input1: Self): Self
}

export interface Negation<Self = unknown> {
  negate(self: Self): Self
}
