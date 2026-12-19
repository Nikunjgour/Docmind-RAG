// Login aur signup ke HTTP input service ko do aur profile JSON mein bhejo.
import * as auth from "../services/auth.js";

// Naam, email aur password se account banao aur 201 bhejo.
export async function signup(req, res) {
  const account = await auth.signup(req.body, req.app.locals);
  res.status(201).json(account);
}

// Email aur password ke badle session bhejo.
export async function login(req, res) {
  const account = await auth.login(req.body, req.app.locals);
  res.json(account);
}

// Reload par middleware se mila verified profile bhejo.
export function me(req, res) {
  res.json({ user: req.user });
}
