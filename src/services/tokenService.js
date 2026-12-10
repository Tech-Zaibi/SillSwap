import { apiRequest } from './apiClient.js';

export async function getTransactions(_userId) {
  const res = await apiRequest('/wallet/transactions');
  return res.transactions;
}

export async function getWalletSummary(_userId) {
  const res = await apiRequest('/wallet/summary');
  return res.summary;
}
