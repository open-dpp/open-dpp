import {
  type LanguageTextDto,
  type PagingParamsDto,
  type PassportFilterParamsDto,
  type PassportPaginationDto,
  type PassportRequestCreateDto,
  Populates,
} from "@open-dpp/dto";
import type { PagingResult } from "./pagination.ts";
import { match, P } from "ts-pattern";
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import apiClient from "../lib/api-client.ts";
import { useErrorHandlingStore } from "../stores/error.handling.ts";
import { HTTPCode } from "../stores/http-codes.ts";
import { useLimitNotification } from "./limit-notification.ts";

export function usePassports() {
  const passports = ref<PassportPaginationDto>();
  const loading = ref(false);
  const route = useRoute();
  const router = useRouter();
  const { t } = useI18n();
  const errorHandlingStore = useErrorHandlingStore();
  const { notifyIfLimitReached } = useLimitNotification();

  const fetchPassports = async (
    pagingParams: PagingParamsDto,
    filter: PassportFilterParamsDto | undefined = undefined,
  ): Promise<PagingResult> => {
    loading.value = true;
    const response = await apiClient.dpp.passports.getAll({
      pagination: pagingParams,
      populate: [Populates.assetAdministrationShells],
      ...(filter && { filter }),
    });
    passports.value = response.data;
    loading.value = false;
    return response.data;
  };

  const createPassport = async (
    params: { templateId: string } | { displayName: LanguageTextDto[] },
  ) => {
    const body = match(params)
      .returnType<PassportRequestCreateDto>()
      .with({ templateId: P.string }, ({ templateId }) => ({
        templateId,
      }))
      .otherwise((data) => ({
        environment: {
          assetAdministrationShells: [{ ...data }],
        },
      }));
    // The user may leave the list before the server has answered
    const listPath = route.path;
    let response;
    try {
      response = await apiClient.dpp.passports.create(body);
    } catch (error) {
      if (!notifyIfLimitReached(error)) {
        errorHandlingStore.logErrorWithNotification(t("passports.errorCreate"), error);
      }
      return undefined;
    }
    if (response.status === HTTPCode.CREATED) {
      await router.push(`${listPath}/${response.data.id}`);
    }
    return response.data;
  };

  return {
    createPassport,
    fetchPassports,
    passports,
    loading,
  };
}
