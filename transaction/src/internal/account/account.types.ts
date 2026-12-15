import { TransactionType } from "../../module/transaction/transaction.types.js";

export type ChangeBalanceParams = {
  userId: string;
  transactionId: string;
  amount: string;
  transactionType: TransactionType;
};
