import { apiRequest } from "@/lib/queryClient";

export interface CheckImageRequest {
  imageUrl?: string;
  uploadId?: string;
  providers?: string[];
  maxCandidates?: number;
  timeoutSec?: number;
  needSnapshot?: boolean;
}

export const imageApi = {
  uploadImage: async (file: File) => {
    const formData = new FormData();
    formData.append('image', file);
    
    const response = await apiRequest('POST', '/api/upload', formData);
    return response.json();
  },

  checkImage: async (request: CheckImageRequest) => {
    const response = await apiRequest('POST', '/api/check', request);
    return response.json();
  },

  getQuery: async (queryId: string) => {
    const response = await apiRequest('GET', `/api/query/${queryId}`);
    return response.json();
  },

  exportQuery: async (queryId: string, format: 'json' | 'csv' = 'json') => {
    const response = await apiRequest('GET', `/api/query/${queryId}/export?format=${format}`);
    
    if (format === 'json') {
      return response.json();
    } else {
      return response.text();
    }
  },

  getRecentQueries: async (limit = 10) => {
    const response = await apiRequest('GET', `/api/queries/recent?limit=${limit}`);
    return response.json();
  }
};
