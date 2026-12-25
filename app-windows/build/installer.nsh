; Textos en gallego del instalador (1.1.0). Las plantillas de electron-builder traen sus propios mensajes en
; muchos idiomas, pero no en gallego: sin esto, con Windows en gallego saldrían en inglés (electron-builder
; rellena con el inglés los que le faltan). Los textos de las páginas estándar los pone NSIS (Galician.nsh).
; Van dentro de «customHeader», que electron-builder inserta DESPUÉS de sus mensajes: un !include suelto puede
; quedar antes, y entonces el inglés de relleno pisa el gallego y la compilación falla (visto en Windows,
; 13/12/2026). NSIS avisa de la redefinición y electron-builder compila con los avisos como errores (-WX): de ahí
; el «!pragma», que solo los silencia entre «push» y «pop». Los identificadores son los de
; templates/nsis/messages.yml (test/empaquetado.js comprueba que estén todos).
!macro customHeader
!pragma warning push
!pragma warning disable all
LangString win7Required 1110 "Requírese Windows 7 ou unha versión superior."
LangString x64WinRequired 1110 "Requírese Windows de 64 bits."
LangString appRunning 1110 "${PRODUCT_NAME} está aberta.$\r$\nPreme Aceptar para pechala.$\r$\nSe non se pecha, téntao manualmente."
LangString appCannotBeClosed 1110 "Non se pode pechar ${PRODUCT_NAME}.$\r$\nPecha a aplicación manualmente e preme Tentar de novo para continuar."
LangString installing 1110 "Instalando, agarda un momento..."
LangString areYouSureToUninstall 1110 "Seguro que queres desinstalar ${PRODUCT_NAME}?"
LangString decompressionFailed 1110 "Non se puideron descomprimir os ficheiros. Tenta executar o instalador de novo."
LangString uninstallFailed 1110 "Non se puideron desinstalar os ficheiros antigos da aplicación. Tenta executar o instalador de novo."
LangString appClosing 1110 "Pechando ${PRODUCT_NAME}..."
!pragma warning pop
!macroend
