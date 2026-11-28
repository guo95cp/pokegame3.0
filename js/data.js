/*
 * ============================================================
 *  재료 · 사이드 메뉴 데이터
 *  파일명 규칙: [분류 접두사][재료명].webp
 *    C = 탄수화물 베이스, P = 웍에서 굽는 육류, T = 토핑, V = 야채
 *  img/bins/     식재료통 이미지 (원본: images/trays)
 *  img/portions/ 집게로 집어 그릇에 담는 소분 이미지 (원본: images/ingredients)
 *  영양성분 키(js/nutrition.js)는 파일명과 같습니다.
 * ============================================================
 */
(function () {
  const CATS = [
    { id: "base", label: "탄수화물" },
    { id: "protein", label: "단백질" },
    { id: "veggie", label: "야채 · 토핑" },
  ];

  // [파일명, 표시 이름, 카테고리, 그릇 배치 폭(px, 그릇 820 기준), 최대 선택 횟수]
  const RAW = [
    ["C메밀면", "메밀면", "base", 230, 2],
    ["C현미밥", "현미밥", "base", 230, 2],

    ["P닭가슴살", "닭가슴살", "protein", 270, 3],
    ["P닭다리살", "닭다리살", "protein", 260, 3],
    ["P부채살", "부채살", "protein", 270, 3],
    ["P안심", "안심", "protein", 255, 3],
    ["P오리고기", "오리고기", "protein", 270, 3],
    ["P우삼겹", "우삼겹", "protein", 265, 3],
    ["P저당갈비", "저당 갈비", "protein", 270, 3],
    ["T연어", "연어", "protein", 235, 3],
    ["T계란", "계란", "protein", 230, 3],
    ["T두부", "두부", "protein", 205, 3],

    ["V야채", "야채", "veggie", 230, 3],
    ["V적채", "적채", "veggie", 185, 3],
    ["V양파", "양파", "veggie", 165, 3],
    ["V토마토", "토마토", "veggie", 175, 3],
    ["V깻잎", "깻잎", "veggie", 175, 3],
    ["V할라피뇨", "할라피뇨", "veggie", 150, 3],
    ["V구운야채믹스", "구운 야채믹스", "veggie", 215, 3],
    ["V스리라차양배추", "스리라차 양배추", "veggie", 190, 3],
    ["T아보카도", "아보카도", "veggie", 225, 3],
    ["T옥수수", "옥수수", "veggie", 150, 3],
    ["T치즈", "치즈", "veggie", 165, 3],
    ["T무설탕김치", "무설탕 김치", "veggie", 185, 3],
    ["T양파후레이크", "양파 후레이크", "veggie", 150, 3],
    ["T김가루", "김가루", "veggie", 160, 3],
    ["T날치알", "날치알", "veggie", 140, 3],
  ];

  window.CATEGORIES = CATS;

  window.INGREDIENTS = RAW.map(
    ([file, name, category, bowlWidth, maxCount]) => {
      const needsCook = file.startsWith("P");
      const portion = `img/portions/${file}.webp`;
      return {
        id: file,
        name,
        category,
        binImage: `img/bins/${file}.webp`,
        portionImage: portion,
        needsCook,
        // 조리 상태별 이미지. null 이면 cooked 이미지에 CSS 필터/색상 보간을 적용합니다.
        // 실제 단계 이미지가 생기면 여기에 경로를 넣으세요. 예) raw: "img/cook/P닭가슴살-raw.webp"
        cookImages: needsCook
          ? { raw: null, cooked: portion, burnt: null }
          : null,
        bowlWidth,
        maxCount,
      };
    },
  );

  /*
   * 사이드 메뉴 — 추가/삭제는 이 배열만 수정하면 됩니다.
   * shot: "front"(정면샷, 트레이 뒤쪽에 세워 배치) / "top"(항공샷, 트레이 바닥에 눕혀 배치)
   * scale: 픽업대 선반 위 크기 비율 · traySize: 트레이 위 크기(음료 = 1, 기본값)
   */
  // image: 픽업대(상단 선반)에 보이는 이미지 · trayImage: 트레이/결과 화면에 올라가는 탑뷰 이미지
  window.SIDES = [
    {
      id: "matcha",
      name: "무설탕 말차 라떼",
      image: "img/sides/side-matcha-latte.webp",
      trayImage: "img/sides/side-matcha-latte-top.webp",
      shot: "front",
      scale: 1,
    },
    {
      id: "ogok",
      name: "무설탕 오곡 라떼",
      image: "img/sides/side-ogok-latte.webp",
      trayImage: "img/sides/side-ogok-latte-top.webp",
      shot: "front",
      scale: 0.92,
    },
    {
      id: "icetea",
      name: "저당 복숭아 아이스티",
      image: "img/sides/side-peach-icetea.webp",
      trayImage: "img/sides/side-peach-icetea-top.webp",
      shot: "front",
      scale: 1,
    },
    {
      id: "americano",
      name: "아이스 아메리카노",
      image: "img/sides/side-americano.webp",
      trayImage: "img/sides/side-americano-top.webp",
      shot: "front",
      scale: 1,
    },
    {
      id: "cassava",
      name: "노밀가루 카사바칩",
      image: "img/sides/side-cassava-chips.webp",
      trayImage: "img/sides/side-cassava-chips-top.webp",
      shot: "top",
      scale: 1,
      traySize: 2, // 트레이 위 크기: 음료(1)의 2배
    },
  ];

  window.NUTRITION_NOTICE =
    "영양성분은 참고용 추정치이며 실제 제공량에 따라 달라질 수 있습니다.";
})();
