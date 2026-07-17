import { API_CONFIG } from "../config/api-config.js";
import { createMockRooms, MOCK_DATA } from "../data/mock-data.js";
import { supabaseCampusApi } from "./supabase-campus-api.js";

async function mockResult(value) {
  await new Promise((resolve) =>
    window.setTimeout(resolve, API_CONFIG.mockDelay),
  );
  return structuredClone(value);
}

const mockCampusApi = {
  getBuildings: () => mockResult(MOCK_DATA.buildings),
  getBuilding: (id) =>
    mockResult(MOCK_DATA.buildings.find((item) => item.id === id)),
  getFloors: (id) => mockResult(MOCK_DATA.floors[id] || []),
  getRooms: (buildingId, floor) =>
    mockResult(createMockRooms(buildingId, floor)),
  getRoom: (buildingId, floor, roomId) =>
    mockResult(
      createMockRooms(buildingId, floor).find(
        (room) => room.id === roomId,
      ),
    ),
};

function getCampusApi() {
  if (API_CONFIG.dataSource === "mock") return mockCampusApi;
  if (API_CONFIG.dataSource === "supabase") return supabaseCampusApi;
  throw new Error(`不支持的数据源：${API_CONFIG.dataSource}`);
}

/** 页面只通过这个稳定接口读取数据，不关心底层是模拟数据还是 Supabase。 */
export const campusApi = {
  getBuildings: (...args) => getCampusApi().getBuildings(...args),
  getBuilding: (...args) => getCampusApi().getBuilding(...args),
  getFloors: (...args) => getCampusApi().getFloors(...args),
  getRooms: (...args) => getCampusApi().getRooms(...args),
  getRoom: (...args) => getCampusApi().getRoom(...args),
};
