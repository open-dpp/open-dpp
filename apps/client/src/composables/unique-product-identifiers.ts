import type {
  CreateGs1UniqueProductIdentifierRequest,
  UniqueProductIdentifierListItemDto,
} from "@open-dpp/dto";
import { type MaybeRefOrGetter, ref, toValue } from "vue";

import apiClient from "../lib/api-client.ts";
import { LOAD_ALL_LIMIT } from "./pagination.ts";

export function useUniqueProductIdentifiers(passportId: MaybeRefOrGetter<string>) {
  const upis = ref<UniqueProductIdentifierListItemDto[]>([]);
  const loading = ref(false);

  /** Loads all identifiers of the passport. */
  const loadUniqueProductIdentifiers = async () => {
    loading.value = true;
    try {
      const response = await apiClient.dpp.passports.getUniqueProductIdentifiers(
        toValue(passportId),
        { limit: LOAD_ALL_LIMIT },
      );
      upis.value = response.data.result;
    } finally {
      loading.value = false;
    }
  };

  const createGs1Upi = async (
    data: CreateGs1UniqueProductIdentifierRequest,
  ): Promise<UniqueProductIdentifierListItemDto> => {
    loading.value = true;
    try {
      const response = await apiClient.dpp.uniqueProductIdentifiers.create(data);
      return response.data;
    } finally {
      loading.value = false;
    }
  };

  const createInternalUpi = async (): Promise<UniqueProductIdentifierListItemDto> => {
    loading.value = true;
    try {
      const response = await apiClient.dpp.uniqueProductIdentifiers.createInternal({
        referenceId: toValue(passportId),
      });
      return response.data;
    } finally {
      loading.value = false;
    }
  };

  const deleteUpi = async (uuid: string): Promise<void> => {
    loading.value = true;
    try {
      await apiClient.dpp.uniqueProductIdentifiers.delete(uuid);
    } finally {
      loading.value = false;
    }
  };

  return {
    upis,
    loading,
    loadUniqueProductIdentifiers,
    createGs1Upi,
    createInternalUpi,
    deleteUpi,
  };
}
